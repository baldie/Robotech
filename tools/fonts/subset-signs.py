# Subsets the city signs' fonts (#995) into public/fonts/signs/.
#
# Sources: the latin WOFF2 of each face from its @fontsource npm package
# (`npm pack @fontsource/<name>`, then files/<name>-latin-400-normal.woff2):
# alfa-slab-one, bebas-neue, righteous, pacifico. All SIL OFL 1.1; each
# package's LICENSE ships as public/fonts/signs/OFL-<name>.txt.
#
# Keeps only the letters signs use, and renames each family "Robotech Sign
# <role>": OFL 1.1 forbids a Modified Version the Reserved Font Name, which
# Alfa Slab and Righteous have. The copyright string (name ID 0) is kept.
#
#   pip install fonttools brotli
#   python3 tools/fonts/subset-signs.py <src.woff2> <out.woff2> "Robotech Sign Slab"
#
# A label with a character outside TEXT letters in the fallback face:
# signText.test.ts holds every label to it.
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

TEXT = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 &'.-"

src, out, family = sys.argv[1], sys.argv[2], sys.argv[3]
opts = subset.Options()
opts.flavor = "woff2"
opts.layout_features = ["kern", "liga", "calt"]
opts.name_IDs = ["*"]
opts.notdef_outline = True

font = TTFont(src)
subsetter = subset.Subsetter(opts)
subsetter.populate(text=TEXT)
subsetter.subset(font)

ps = family.replace(" ", "")
for rec in font["name"].names:
    if rec.nameID in (1, 4, 16):
        rec.string = family
    elif rec.nameID == 6:
        rec.string = ps + "-Regular"
    elif rec.nameID == 3:
        rec.string = ps + "-subset-issue-995"
    elif rec.nameID in (2, 17):
        rec.string = "Regular"
font.flavor = "woff2"
font.save(out)
