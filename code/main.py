"""Entry point to generate output.csv from the CAMPAIGNIQ decision engine.

Usage:
    python code/main.py
"""

from __future__ import annotations

import os
import sys

CODE_DIR = os.path.dirname(os.path.abspath(__file__))
if CODE_DIR not in sys.path:
    sys.path.insert(0, CODE_DIR)

import engine  # noqa: E402


def main() -> None:
    plans = engine.run_all()
    print(f"Wrote {len(plans)} plans to {engine.OUTPUT_CSV}")


if __name__ == "__main__":
    main()
