"""Generate synthetic XLSForms and run the local U5b comparators."""

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path
from time import perf_counter

LAB = Path(__file__).resolve().parents[3] / "node_modules" / "u5b"
sys.path.insert(0, str(LAB / "python"))

from openpyxl import Workbook
from pyxform.xls2xform import xls2xform_convert
import rxeval


def field(name, kind="text", **rules):
    return {"type": kind, "name": name, "label": name.replace("_", " "), **rules}


def route():
    return field("route", "select_one routes", required="yes")


# The second entry is a hand-authored XFormTest scenario, keyed by field name.
FIXTURES = {
    "T01": ([field("age", "integer", required="yes", constraint=". >= 0 and . <= 120"),
             field("adult_followup", relevant="${age} > 18")],
            {"age": 18, "adult_followup": "relevant: 1"}),
    "T02": ([field("hours", "integer", constraint=". >= 0 and . < 40")], {"hours": 40}),
    "U01": ([route(), field("followup", relevant="${route} = 'legacy'")],
            {"route": "local", "followup": "relevant: 1"}),
    "U02": ([route(), field("followup", relevant="/data/route_typo = 'local'")],
            {"route": "local", "followup": "relevant: 1"}),
    "D01": ([route(), field("slots", "integer", required="yes",
                           constraint="(${route} = 'local' and . > 5 and . <= 5) or (${route} = 'remote' and . = 1)")],
            {"route": "local", "slots": 1}),
    "D02": ([route(), field("office", "select_one offices", required="yes", choice_filter="area = ${route}")],
            {"route": "remote", "office": "main"}),
    "H01": ([route(), field("detail", relevant="${route} = 'legacy'", required="yes")],
            {"route": "local", "detail": "relevant: 1"}),
    "H02": ([route(), field("consent_code", relevant="${route} = 'local'", required="yes")],
            {"route": "remote", "consent_code": "relevant: 1"}),
    "C01": ([field("temperature", "integer", constraint=". >= 10 and . < 10")], {"temperature": 10}),
    "C02": ([field("category", "select_one routes", constraint=". = 'local' and . = 'remote'")],
            {"category": "local"}),
}


def convert(case, directory, authored=False):
    fields, assertions = FIXTURES[case]
    workbook = Workbook()
    survey = workbook.active
    survey.title = "survey"
    headers = ["type", "name", "label", "relevant", "constraint", "required", "choice_filter"]
    if authored:
        headers.append("bind::xform-test-linearAssert")
    survey.append(headers)
    for question in fields:
        row = dict(question)
        if authored:
            row[headers[-1]] = assertions.get(row["name"])
        survey.append([row.get(header) for header in headers])
    if any(question["type"].startswith("select_one") for question in fields):
        choices = workbook.create_sheet("choices")
        choices.append(["list_name", "name", "label", "area"])
        choices.append(["routes", "local", "Local"])
        choices.append(["routes", "remote", "Remote"])
        if case == "D02":
            choices.append(["offices", "main", "Main office", "local"])
            choices.append(["offices", "annex", "Annex", "local"])
    settings = workbook.create_sheet("settings")
    settings.append(["form_title", "form_id", "version", "name", "default_language"])
    settings.append([case, case.lower(), "1", "data", "English (en)"])
    directory.mkdir(parents=True, exist_ok=True)
    workbook_path = directory / f"{case}.xlsx"
    xml_path = workbook_path.with_suffix(".xml")
    workbook.save(workbook_path)
    started = perf_counter()
    warnings = xls2xform_convert(workbook_path, xml_path, validate=False)
    return workbook_path, xml_path, warnings, round((perf_counter() - started) * 1000, 2)


def run(*command):
    try:
        result = subprocess.run(command, capture_output=True, encoding="utf-8", errors="replace", timeout=45,
                                env={**os.environ, "PYTHONPATH": str(LAB / "python")})
    except (OSError, subprocess.TimeoutExpired) as exc:
        return {"runner_error": str(exc)}
    return {"exit": result.returncode, "stdout": result.stdout.strip(), "stderr": result.stderr.strip()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("case", nargs="*", metavar="CASE", help=", ".join(FIXTURES))
    parser.add_argument("--convert-only", action="store_true")
    args = parser.parse_args()
    if unknown := set(args.case) - FIXTURES.keys():
        parser.error(f"unknown fixture: {', '.join(sorted(unknown))}")
    for case in args.case or FIXTURES:
        workbook, xml, warnings, convert_ms = convert(case, LAB / "fixtures")
        results = {"case": case, "pyxform": warnings, "convert_ms": convert_ms}
        if not args.convert_only:
            _, scenario, _, _ = convert(case, LAB / "scenarios", authored=True)
            node20 = next(LAB.glob("node20/*/node.exe"), "node")
            java8 = next(LAB.glob("java8/*/bin/java.exe"), "java")
            results.update({
                "rxeval": rxeval.check_form(str(xml)),
                "enketo": run(node20, LAB / "enketo/node_modules/enketo-validate/validate", xml),
                "odk_validate": run(os.getenv("U5B_JAVA", "java"), "-jar", LAB / "ODK-Validate-v2.0.0.jar", xml),
                "swiss_tph": run(sys.executable, LAB / "check_xlsform.py", workbook),
                "xform_test": run(java8, "-jar", LAB / "xform-test-0.3.2.jar", scenario),
            })
        print(json.dumps(results), flush=True)


if __name__ == "__main__":
    main()
