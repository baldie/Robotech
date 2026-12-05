#!/usr/bin/env python3
"""Tests for kanban.py. Run: python test_kanban.py"""

import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "kanban.py")

FIXTURE = """<!-- This is a Kanban Board file created with MD Kanban extension -->
<!-- GitHub: https://github.com/jebakumarj/md-kanban -->
<!-- VS Code Extension: Search "MD Kanban" in the extension store (ID: jeddak.md-kanban) -->

# Robotech Board

## To Do

#### Add constitution
<!-- id: task-1796429692377-0 -->

#### Ingest PocketSquire Retro
<!-- id: task-1796429709357-8 -->

## In Progress

#### Create repo
<!-- id: task-1796429700139-3 -->

## Done
"""


class KanbanTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.board = os.path.join(self.dir, "Robotech.kanban.md")
        with open(self.board, "w", encoding="utf-8", newline="") as fh:
            fh.write(FIXTURE)

    def tearDown(self):
        shutil.rmtree(self.dir, ignore_errors=True)

    def run_cmd(self, *args, **kwargs):
        expect_fail = kwargs.pop("expect_fail", False)
        proc = subprocess.run(
            [sys.executable, SCRIPT, "--file", self.board] + list(args),
            capture_output=True,
            text=True,
        )
        if expect_fail:
            self.assertNotEqual(proc.returncode, 0, "expected failure, got:\n" + proc.stdout)
        else:
            self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        return proc.stdout + proc.stderr

    def read(self):
        with open(self.board, "r", encoding="utf-8", newline="") as fh:
            return fh.read()

    def ids(self):
        return re.findall(r"id: (task-\S+) -->", self.read())

    # --- structural invariants --------------------------------------------

    def test_roundtrip_is_byte_identical(self):
        """Parsing and re-rendering without changes must not churn the file."""
        self.run_cmd("add", "Temp card")
        self.run_cmd("remove", "Temp card")
        self.assertEqual(self.read(), FIXTURE)

    def test_no_crlf_introduced(self):
        self.run_cmd("add", "Set up CI")
        self.assertNotIn("\r", self.read(), "script introduced CR bytes")

    def test_preamble_preserved(self):
        self.run_cmd("add", "Set up CI")
        self.run_cmd("move", "Create repo", "--to", "Done")
        text = self.read()
        self.assertIn("MD Kanban extension -->", text)
        self.assertIn("ID: jeddak.md-kanban", text)
        self.assertIn("# Robotech Board", text)

    def test_column_order_preserved(self):
        self.run_cmd("move", "Create repo", "--to", "Done")
        text = self.read()
        self.assertLess(text.index("## To Do"), text.index("## In Progress"))
        self.assertLess(text.index("## In Progress"), text.index("## Done"))

    # --- ids ---------------------------------------------------------------

    def test_new_id_is_unique_and_not_derived(self):
        before = set(self.ids())
        self.run_cmd("add", "Set up CI")
        after = self.ids()
        self.assertEqual(len(after), len(set(after)), "duplicate ids: %s" % after)
        new = [i for i in after if i not in before]
        self.assertEqual(len(new), 1)
        stamp = new[0].split("-")[1]
        old_stamps = {i.split("-")[1] for i in before}
        self.assertNotIn(stamp, old_stamps, "id reused an existing card's timestamp")

    def test_many_adds_all_unique(self):
        for n in range(12):
            self.run_cmd("add", "Task number %d" % n)
        ids = self.ids()
        self.assertEqual(len(ids), len(set(ids)), "collision across rapid adds: %s" % ids)

    def test_move_keeps_id(self):
        self.run_cmd("move", "Create repo", "--to", "Done")
        self.assertIn("task-1796429700139-3", self.read())

    # --- behaviour ---------------------------------------------------------

    def test_add_defaults_to_todo(self):
        self.run_cmd("add", "Set up CI")
        todo = self.read().split("## In Progress")[0]
        self.assertIn("#### Set up CI", todo)

    def test_title_sentence_cased(self):
        self.run_cmd("add", "choose game platform & tech")
        self.assertIn("#### Choose game platform & tech", self.read())

    def test_move_by_substring_and_by_id(self):
        self.run_cmd("move", "constitution", "--to", "In Progress")
        self.assertIn("Add constitution", self.read().split("## In Progress")[1])
        self.run_cmd("move", "task-1796429692377-0", "--to", "Done")
        self.assertIn("Add constitution", self.read().split("## Done")[1])

    def test_rename_preserves_id(self):
        self.run_cmd("rename", "Create repo", "Set up GitHub repo")
        text = self.read()
        self.assertIn("#### Set up GitHub repo", text)
        self.assertIn("task-1796429700139-3", text)

    def test_list_shows_counts(self):
        out = self.run_cmd("list")
        self.assertIn("## To Do (2)", out)
        self.assertIn("## Done (0)", out)

    # --- refusals ----------------------------------------------------------

    def test_duplicate_title_refused(self):
        out = self.run_cmd("add", "Add constitution", expect_fail=True)
        self.assertIn("already exists", out)

    def test_unknown_column_refused_and_lists_columns(self):
        out = self.run_cmd("add", "X", "--to", "Backlog", expect_fail=True)
        self.assertIn("no such column", out)
        self.assertIn("To Do", out)

    def test_unknown_card_refused(self):
        out = self.run_cmd("move", "nonexistent", "--to", "Done", expect_fail=True)
        self.assertIn("no card matching", out)

    def test_ambiguous_card_refused(self):
        self.run_cmd("add", "Review the constitution draft")
        out = self.run_cmd("move", "constitution", "--to", "Done", expect_fail=True)
        self.assertIn("ambiguous", out)

    def test_file_flag_accepted_after_subcommand(self):
        """`kanban.py list --file X` must work, not just `--file X list`."""
        proc = subprocess.run(
            [sys.executable, SCRIPT, "list", "--file", self.board],
            capture_output=True,
            text=True,
        )
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn("## To Do (2)", proc.stdout)

        proc = subprocess.run(
            [sys.executable, SCRIPT, "add", "Set up CI", "--file", self.board],
            capture_output=True,
            text=True,
        )
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn("#### Set up CI", self.read())

    def test_crlf_board_is_normalised_not_corrupted(self):
        with open(self.board, "w", encoding="utf-8", newline="") as fh:
            fh.write(FIXTURE.replace("\n", "\r\n"))
        self.run_cmd("add", "Set up CI")
        text = self.read()
        self.assertNotIn("\r", text)
        self.assertIn("#### Add constitution", text)
        self.assertIn("#### Set up CI", text)


    # --- body -------------------------------------------------------------

    def test_body_set_and_replaced(self):
        self.run_cmd("body", "constitution", "First draft.")
        self.assertIn("First draft.", self.read())
        self.run_cmd("body", "constitution", "Second draft.")
        text = self.read()
        self.assertIn("Second draft.", text)
        self.assertNotIn("First draft.", text)

    def test_body_append_keeps_earlier_text(self):
        self.run_cmd("body", "constitution", "First.")
        self.run_cmd("body", "constitution", "Second.", "--append")
        text = self.read()
        self.assertIn("First.", text)
        self.assertIn("Second.", text)

    def test_body_preserves_blank_lines_between_paragraphs(self):
        two_paras = "Para one." + chr(10) + chr(10) + "Para two."
        self.run_cmd("body", "constitution", two_paras)
        self.assertIn(two_paras, self.read())
        # A second no-op edit must not accumulate or drop blank lines.
        before = self.read()
        self.run_cmd("move", "constitution", "--to", "Done")
        self.assertIn(two_paras, self.read())
        self.assertEqual(before.count(chr(10) + chr(10)), self.read().count(chr(10) + chr(10)))

    def test_body_survives_move_and_keeps_id(self):
        self.run_cmd("body", "constitution", "Decision text.")
        card_ids = self.ids()
        self.run_cmd("move", "constitution", "--to", "Done")
        self.assertEqual(sorted(card_ids), sorted(self.ids()))
        self.assertIn("Decision text.", self.read())

    def test_body_does_not_leak_into_next_card(self):
        self.run_cmd("body", "constitution", "Only mine.")
        text = self.read()
        after = text.split("#### Ingest PocketSquire Retro")[1]
        self.assertNotIn("Only mine.", after)

    # --- column -----------------------------------------------------------

    def test_column_appended_by_default(self):
        self.run_cmd("column", "Needs David")
        self.assertIn("## Needs David", self.read())
        out = self.run_cmd("list")
        self.assertLess(out.index("## Done"), out.index("## Needs David"))

    def test_column_inserted_before(self):
        self.run_cmd("column", "Needs David", "--before", "To Do")
        out = self.run_cmd("list")
        self.assertLess(out.index("## Needs David"), out.index("## To Do"))

    def test_column_accepts_cards(self):
        self.run_cmd("column", "Needs David", "--before", "To Do")
        self.run_cmd("add", "Decide run length", "--to", "Needs David")
        text = self.read()
        self.assertLess(text.index("#### Decide run length"), text.index("## To Do"))

    def test_duplicate_column_refused(self):
        out = self.run_cmd("column", "to do", expect_fail=True)
        self.assertIn("already exists", out)

    def test_column_does_not_introduce_crlf(self):
        self.run_cmd("column", "Needs David", "--before", "To Do")
        self.assertNotIn(chr(13), self.read())


if __name__ == "__main__":
    unittest.main(verbosity=2)
