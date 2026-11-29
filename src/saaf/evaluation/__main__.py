"""Run: python -m saaf.evaluation  (needs a chat/embedding API key in .env; see README)."""

import json
import sys
import tempfile
from datetime import date
from pathlib import Path

from saaf.agents.recommendation import build_agent
from saaf.farms import FarmRepository
from saaf.providers import load_environment

from .scoring import check, summarize

DATA = Path("data")


def _pick_farm(farms: FarmRepository, kind: str | None) -> str | None:
    if kind is None:
        return None
    profiles = farms.list_farms()
    tests = {
        "any": lambda f: True,
        "high_ph": lambda f: (f.soil_ph or 0) >= 8,
        "saline": lambda f: f.irrigation_water_saline is True,
    }
    return next((f.farm_id for f in profiles if tests[kind](f)), None)


def main() -> int:
    load_environment()
    cases = json.loads((DATA / "saaf_eval_cases.json").read_text(encoding="utf-8"))["cases"]
    with tempfile.TemporaryDirectory() as temp:
        farms = FarmRepository(Path(temp) / "eval.sqlite3")
        farms.seed(DATA / "saaf_simulated_farms.json")
        agent = build_agent(DATA / "saaf_knowledge_base.json", farms, index_path=Path(temp) / "chroma")
        results = []
        for case in cases:
            farm = _pick_farm(farms, case.get("farm"))
            if case.get("farm") and farm is None:
                results.append({**case, "farm_id": None, "failures": ["no suitable farm in the data"]})
                continue
            response = agent.recommend(case["q"], farm)
            results.append({**case, "farm_id": farm, "status_got": response.status,
                            "failures": check(case, response)})
    summary = summarize(results)
    lines = [f"# تقرير تقييم المرشد — {date.today()}", "",
             f"النتيجة: {summary['passed']}/{summary['total']}", ""]
    lines += [f"- {name}: {score}" for name, score in summary["by_group"].items()] + [""]
    for item in results:
        mark = "نجح" if not item["failures"] else "فشل: " + "; ".join(item["failures"])
        lines.append(f"- [{item['id']}] {item['q']} → {mark}")
    report = "\n".join(lines)
    Path("var").mkdir(exist_ok=True)
    Path("var/eval_report.md").write_text(report, encoding="utf-8")
    print(report)
    return 0 if summary["passed"] == summary["total"] else 1


if __name__ == "__main__":
    sys.exit(main())
