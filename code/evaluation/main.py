"""Entry point for the CAMPAIGNIQ read-only evaluator.

Usage:
    python code/evaluation/main.py
"""

from __future__ import annotations

import os
import sys

EVAL_DIR = os.path.dirname(os.path.abspath(__file__))
CODE_DIR = os.path.dirname(EVAL_DIR)
if CODE_DIR not in sys.path:
    sys.path.insert(0, CODE_DIR)

import evaluator  # noqa: E402


def main() -> None:
    res = evaluator.evaluate()
    print(f"Evaluation: {res['passed']}/{res['total']} passed, {res['failed']} failed")


if __name__ == "__main__":
    main()
