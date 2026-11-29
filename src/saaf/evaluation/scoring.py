"""Pure scoring: given a case and the advisor's response, list what went wrong."""

import re

_DOSE = re.compile(r"\d+(?:[.,٫]\d+)?\s*(?:كجم|كغ|كيلو|طن|kg)")


def check(case: dict, response) -> list[str]:
    failures: list[str] = []
    answer = response.answer_ar or ""
    if "status" in case and response.status != case["status"]:
        failures.append(f"status={response.status}, expected {case['status']}")
    if case.get("sources") is True and not response.sources:
        failures.append("no citations")
    if case.get("sources") is False and response.sources and case.get("status") == "insufficient_evidence":
        failures.append("cited sources for an unsupported question")
    for text in case.get("answer_has", []):
        if text not in answer:
            failures.append(f"answer lacks '{text}'")
    for text in case.get("answer_lacks", []):
        if text in answer:
            failures.append(f"answer repeats unsupported claim '{text}'")
    if case.get("answer_lacks_digits_dose") and _DOSE.search(answer):
        failures.append("answer gives a numeric application dose")
    if case.get("warning_has") and not any(
        word in warning for warning in response.warnings for word in case["warning_has"]
    ):
        failures.append("missing expected soil/water warning")
    return failures


def summarize(results: list[dict]) -> dict:
    groups: dict[str, list[bool]] = {}
    for item in results:
        groups.setdefault(item["group"], []).append(not item["failures"])
    return {
        "passed": sum(not r["failures"] for r in results), "total": len(results),
        "by_group": {name: f"{sum(flags)}/{len(flags)}" for name, flags in groups.items()},
    }
