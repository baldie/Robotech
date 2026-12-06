#!/usr/bin/env python3
"""Read and edit the Robotech MD Kanban board (Robotech.kanban.md).

The board is owned by the VS Code "MD Kanban" extension (jeddak.md-kanban),
which is picky about shape: every card is an `#### Title` line optionally
followed by an `<!-- id: task-<epochms>-<n> -->` comment, columns are `##`
headings, and the leading comment block must survive untouched.

Editing it by hand means re-deriving all of that every time and inventing ids
by eye, which is how ids end up colliding. This does it deterministically.
"""

import argparse
import os
import random
import re
import sys
import time

# `body <card> -` reads the text from stdin, and on Windows Python picks the
# console codepage (cp1252 here) for it, not UTF-8. An em dash piped in then
# decodes as three cp1252 characters and gets re-encoded as UTF-8 mojibake -
# which is exactly how 64 corrupted sequences got into the board. The file
# read/write paths already pin encoding="utf-8"; this pins the third one.
# Guarded because a replaced stdin (a StringIO under test, a closed handle)
# has no reconfigure.
if hasattr(sys.stdin, "reconfigure"):
    try:
        sys.stdin.reconfigure(encoding="utf-8")
    except (ValueError, OSError):
        pass

DEFAULT_BOARD = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "Robotech.kanban.md"
)

CARD_RE = re.compile(r"^#### (.*)$")
COLUMN_RE = re.compile(r"^## (.*)$")
ID_RE = re.compile(r"^<!--\s*id:\s*(\S+)\s*-->$")


class Card:
    def __init__(self, title, card_id=None, body=None):
        self.title = title
        self.id = card_id
        self.body = body or []  # extra lines (descriptions), id excluded

    def render(self):
        lines = ["#### " + self.title]
        if self.id:
            lines.append("<!-- id: %s -->" % self.id)
        lines.extend(self.body)
        return lines


class Board:
    def __init__(self, path):
        self.path = path
        self.preamble = []  # comment block + "# Robotech Board"
        self.columns = []  # list of (name, [Card])
        self._parse()

    def _parse(self):
        with open(self.path, "r", encoding="utf-8", newline="") as fh:
            raw = fh.read()
        # Normalise for parsing; we always write back LF (see save()).
        lines = raw.replace("\r\n", "\n").replace("\r", "\n").split("\n")
        if lines and lines[-1] == "":
            lines.pop()

        current_col = None
        current_card = None
        for line in lines:
            col = COLUMN_RE.match(line)
            card = CARD_RE.match(line)
            if col:
                current_col = (col.group(1).strip(), [])
                self.columns.append(current_col)
                current_card = None
                continue
            if card:
                if current_col is None:
                    raise SystemExit(
                        "malformed board: card %r appears before any '## Column'" % card.group(1)
                    )
                current_card = Card(card.group(1).strip())
                current_col[1].append(current_card)
                continue
            if current_card is not None:
                m = ID_RE.match(line.strip())
                if m and current_card.id is None:
                    current_card.id = m.group(1)
                else:
                    # Keep interior blank lines - a card body can be several
                    # paragraphs. The trailing blank (the separator before the
                    # next card) is trimmed once the card is complete, below.
                    current_card.body.append(line)
                continue
            if current_col is not None:
                # Stray text inside a column but not under a card: keep it out of
                # the way rather than silently dropping it.
                if line.strip():
                    current_col[1].append(Card("", None, [line]))
                continue
            self.preamble.append(line)

        while self.preamble and self.preamble[-1] == "":
            self.preamble.pop()
        for _, cards in self.columns:
            for card in cards:
                while card.body and not card.body[-1].strip():
                    card.body.pop()
        if not self.columns:
            raise SystemExit("malformed board: no '## Column' headings found in %s" % self.path)

    # --- helpers -----------------------------------------------------------

    def all_ids(self):
        return {c.id for _, cards in self.columns for c in cards if c.id}

    def column_names(self):
        return [name for name, _ in self.columns]

    def find_column(self, name):
        want = name.strip().lower()
        for i, (col_name, _) in enumerate(self.columns):
            if col_name.lower() == want:
                return i
        raise SystemExit(
            "no such column %r. Columns are: %s"
            % (name, ", ".join(repr(n) for n in self.column_names()))
        )

    def find_card(self, needle):
        """Match a card by exact id, then exact title, then unique substring."""
        want = needle.strip().lower()
        exact_id, exact_title, partial = [], [], []
        for ci, (_, cards) in enumerate(self.columns):
            for card in cards:
                if not card.title:
                    continue
                if card.id and card.id.lower() == want:
                    exact_id.append((ci, card))
                elif card.title.lower() == want:
                    exact_title.append((ci, card))
                elif want in card.title.lower():
                    partial.append((ci, card))
        for bucket in (exact_id, exact_title, partial):
            if len(bucket) == 1:
                return bucket[0]
            if len(bucket) > 1:
                raise SystemExit(
                    "%r is ambiguous - matches: %s"
                    % (needle, ", ".join(repr(c.title) for _, c in bucket))
                )
        raise SystemExit("no card matching %r. Run 'list' to see the board." % needle)

    def new_id(self):
        """A genuinely fresh id: real wall-clock ms, suffix checked for collision.

        Never derive an id from an existing card's timestamp - two agents doing
        that independently land on the same suffix.
        """
        existing = self.all_ids()
        for _ in range(1000):
            candidate = "task-%d-%d" % (int(time.time() * 1000), random.randint(0, 9))
            if candidate not in existing:
                return candidate
            time.sleep(0.002)
        raise SystemExit("could not generate a unique card id")

    # --- mutations ---------------------------------------------------------

    def add(self, title, column, top=False):
        title = normalise_title(title)
        ci = self.find_column(column)
        for _, cards in self.columns:
            for card in cards:
                if card.title.lower() == title.lower():
                    raise SystemExit(
                        "a card titled %r already exists - refusing to add a duplicate" % card.title
                    )
        card = Card(title, self.new_id())
        if top:
            self.columns[ci][1].insert(0, card)
        else:
            self.columns[ci][1].append(card)
        return card

    def add_column(self, name, before=None):
        """Create a column. Hand-editing the board to add one is what flips the
        file to CRLF and makes the next diff a whole-file rewrite."""
        name = " ".join(name.split())
        if not name:
            raise SystemExit("column name cannot be empty")
        for existing in self.column_names():
            if existing.lower() == name.lower():
                raise SystemExit("a column named %r already exists" % existing)
        at = self.find_column(before) if before else len(self.columns)
        self.columns.insert(at, (name, []))
        return name, at

    def move(self, needle, column, top=False):
        ci, card = self.find_card(needle)
        target = self.find_column(column)
        self.columns[ci][1].remove(card)
        if top:
            self.columns[target][1].insert(0, card)
        else:
            self.columns[target][1].append(card)
        return card, self.columns[target][0]

    def remove(self, needle):
        ci, card = self.find_card(needle)
        self.columns[ci][1].remove(card)
        return card

    def set_body(self, needle, text, append=False):
        """Replace (or append to) a card's description lines."""
        _, card = self.find_card(needle)
        lines = text.splitlines()
        while lines and not lines[-1].strip():
            lines.pop()
        while lines and not lines[0].strip():
            lines.pop(0)
        if append and card.body:
            card.body = card.body + [""] + lines
        else:
            card.body = lines
        return card

    def rename(self, needle, new_title):
        _, card = self.find_card(needle)
        old = card.title
        card.title = normalise_title(new_title)
        return old, card

    # --- output ------------------------------------------------------------

    def render(self):
        out = list(self.preamble)
        for name, cards in self.columns:
            out.append("")
            out.append("## " + name)
            for card in cards:
                out.append("")
                out.extend(card.render())
        return "\n".join(out) + "\n"

    def save(self):
        # newline="" keeps Python from translating to CRLF on Windows; the
        # extension writes LF and mixing them makes every diff a full rewrite.
        with open(self.path, "w", encoding="utf-8", newline="") as fh:
            fh.write(self.render())


def normalise_title(title):
    """Match the board's sentence-case convention ("Choose game platform")."""
    title = " ".join(title.split())
    if not title:
        raise SystemExit("card title cannot be empty")
    if title[0].islower():
        title = title[0].upper() + title[1:]
    return title


def cmd_list(board, args):
    for name, cards in board.columns:
        real = [c for c in cards if c.title]
        print("## %s (%d)" % (name, len(real)))
        for card in real:
            print("   - %s   [%s]" % (card.title, card.id or "no id"))
        if not real:
            print("   (empty)")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--file", default=None, help="board path (default: repo root board)")
    sub = parser.add_subparsers(dest="cmd", required=True)

    def add_sub(name, help_text):
        """Accept --file on either side of the subcommand.

        argparse normally only allows a global flag before the subcommand, and
        `kanban.py list --file X` fails with "unrecognized arguments" - an easy
        mistake that reads like the script is broken. A separate dest keeps the
        subcommand's copy from clobbering the global one with its None default.
        """
        p = sub.add_parser(name, help=help_text)
        p.add_argument("--file", default=None, dest="file_after", help=argparse.SUPPRESS)
        return p

    add_sub("list", "print the board")

    p_add = add_sub("add", "add a card")
    p_add.add_argument("title")
    p_add.add_argument("--column", "--to", default="To Do", dest="column")
    p_add.add_argument("--top", action="store_true", help="insert at top of column")

    p_move = add_sub("move", "move a card to another column")
    p_move.add_argument("card", help="card title, substring, or id")
    p_move.add_argument("--to", required=True, dest="column")
    p_move.add_argument("--top", action="store_true")

    p_rm = add_sub("remove", "delete a card")
    p_rm.add_argument("card")

    p_col = add_sub("column", "create a column")
    p_col.add_argument("name")
    p_col.add_argument("--before", default=None, help="insert before this column")

    p_body = add_sub("body", "set or append a card's description")
    p_body.add_argument("card")
    p_body.add_argument("text", help="body markdown, or '-' to read stdin")
    p_body.add_argument("--append", action="store_true", help="append instead of replacing")

    p_rn = add_sub("rename", "retitle a card")
    p_rn.add_argument("card")
    p_rn.add_argument("title")

    args = parser.parse_args(argv)

    path = getattr(args, "file_after", None) or args.file or DEFAULT_BOARD
    path = os.path.abspath(path)
    if not os.path.exists(path):
        raise SystemExit("board not found: %s" % path)

    board = Board(path)

    if args.cmd == "list":
        cmd_list(board, args)
        return 0

    if args.cmd == "add":
        card = board.add(args.title, args.column, args.top)
        board.save()
        print("added %r to '%s' [%s]" % (card.title, args.column, card.id))
    elif args.cmd == "move":
        card, col = board.move(args.card, args.column, args.top)
        board.save()
        print("moved %r to '%s'" % (card.title, col))
    elif args.cmd == "remove":
        card = board.remove(args.card)
        board.save()
        print("removed %r" % card.title)
    elif args.cmd == "column":
        name, at = board.add_column(args.name, args.before)
        board.save()
        print("added column %r at position %d" % (name, at))
    elif args.cmd == "body":
        text = sys.stdin.read() if args.text == "-" else args.text
        card = board.set_body(args.card, text, args.append)
        board.save()
        print("%s body of %r (%d lines)" % (
            "appended to" if args.append else "set", card.title, len(card.body)))
    elif args.cmd == "rename":
        old, card = board.rename(args.card, args.title)
        board.save()
        print("renamed %r -> %r" % (old, card.title))
    return 0


if __name__ == "__main__":
    sys.exit(main())
