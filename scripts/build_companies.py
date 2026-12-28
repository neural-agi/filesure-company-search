"""Validate the source CSV and build the static company snapshot."""

import argparse
import csv
import json
import re
from datetime import date
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "companies.csv"
OUTPUT = ROOT / "docs" / "data" / "companies.json"
FIELDS = (
    "company_number", "name", "old_name", "state", "incorporated", "status",
    "paid_up_capital_inr",
)
CIN = re.compile(r"[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}")
MAX_SAFE_INTEGER = 2**53 - 1


def load_companies(source):
    companies = []
    seen = set()
    with source.open(encoding="utf-8", newline="") as file:
        reader = csv.reader(file, strict=True)
        if tuple(next(reader, [])) != FIELDS:
            raise ValueError("Unexpected CSV header")

        for row in reader:
            line = reader.line_num
            if len(row) != len(FIELDS):
                raise ValueError(f"Line {line}: expected {len(FIELDS)} fields")
            cin, name, former_name, state, incorporated, status, capital = row
            if not CIN.fullmatch(cin):
                raise ValueError(f"Line {line}: malformed CIN {cin!r}")
            if cin in seen:
                raise ValueError(f"Line {line}: duplicate CIN {cin}")
            if not all(value.strip() for value in (name, state, status)):
                raise ValueError(f"Line {line}: missing name, state, or status")
            try:
                parsed_date = date.fromisoformat(incorporated)
            except ValueError as error:
                raise ValueError(f"Line {line}: invalid incorporation date") from error
            if parsed_date.isoformat() != incorporated or incorporated[:4] != cin[8:12]:
                raise ValueError(f"Line {line}: date must be YYYY-MM-DD and agree with the CIN year")
            if not re.fullmatch(r"[0-9]+", capital) or int(capital) > MAX_SAFE_INTEGER:
                raise ValueError(f"Line {line}: paid-up capital must be a nonnegative safe integer")

            seen.add(cin)
            companies.append({
                "cin": cin,
                "name": name,
                "formerName": former_name if former_name.strip() else None,
                "state": state,
                "incorporated": incorporated,
                "status": status,
                "paidUpCapitalInr": int(capital),
            })

    if not companies:
        raise ValueError("CSV contains no companies")
    return companies


def snapshot_bytes(companies):
    records = (json.dumps(company, ensure_ascii=False) for company in companies)
    return ("[\n  " + ",\n  ".join(records) + "\n]\n").encode("utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify the snapshot without writing it")
    args = parser.parse_args()
    try:
        companies = load_companies(SOURCE)
        expected = snapshot_bytes(companies)
        if args.check:
            if not OUTPUT.is_file() or OUTPUT.read_bytes() != expected:
                parser.exit(1, "Snapshot is missing or stale. Run python scripts/build_companies.py.\n")
        else:
            OUTPUT.parent.mkdir(parents=True, exist_ok=True)
            OUTPUT.write_bytes(expected)
    except (ValueError, OSError, csv.Error) as error:
        parser.exit(1, f"Company data error: {error}\n")

    action = "Verified" if args.check else "Generated"
    print(f"{action} {len(companies)} companies in {OUTPUT.relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    main()
