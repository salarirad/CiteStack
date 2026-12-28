#!/bin/sh
# Needs Node, Python 3, and: pip install playwright && playwright install chromium
# The browser tests load the extension on a stand-in page, not on real Google Docs.
set -e
cd "$(dirname "$0")"
node scan.test.js
python3 test_cite_and_format.py
python3 test_link_typed.py apa
python3 test_link_typed.py num
python3 test_link_typed.py sci
python3 test_sidebar.py plain
python3 test_options_card.py plain
python3 test_library.py apa
