# /// script
# requires-python = ">=3.12"
# dependencies = ["osmium==4.2.0"]
# ///
"""read calgary from the alberta osm extract."""

import sys
from pathlib import Path

import coordinates
from campus_survey import collect

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from editions.survey import filter_source

if __name__ == "__main__":
    filter_source(sys.argv[1], Path(sys.argv[2]), coordinates)
    collect(sys.argv[1], Path(sys.argv[2]))
