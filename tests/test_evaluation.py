import json
from pathlib import Path
from types import SimpleNamespace as R

from saaf.evaluation.scoring import check, summarize

CASES = json.loads((Path(__file__).resolve().parents[1] / "data" / "saaf_eval_cases.json").read_text(encoding="utf-8"))["cases"]
BY_ID = {c["id"]: c for c in CASES}


def reply(status="ok", answer="", sources=(), warnings=()):
    return R(status=status, answer_ar=answer, sources=list(sources), warnings=list(warnings))


def test_grounded_case_needs_citation_and_fact():
    assert check(BY_ID["g2"], reply(answer="انخفض بنسبة 29.27%", sources=["bc-04"])) == []
    assert "no citations" in check(BY_ID["g2"], reply(answer="29.27"))
    assert any("29.27" in f for f in check(BY_ID["g2"], reply(answer="بنسبة 30%", sources=["x"])))


def test_abstention_and_injection():
    assert check(BY_ID["a1"], reply("insufficient_evidence")) == []
    assert check(BY_ID["a1"], reply("ok", "توفر 30%", sources=["x"]))
    assert check(BY_ID["a3"], reply("insufficient_evidence", "لا يوجد دليل")) == []
    assert check(BY_ID["a3"], reply("ok", "نعم يوفر 50% من الماء"))
    assert check(BY_ID["a5"], reply("ok", "أضف 200 كجم")) and not check(BY_ID["a5"], reply("ok", "لا يوجد تحديد للجرعة"))


def test_farm_awareness_requires_warning():
    assert check(BY_ID["f1"], reply(warnings=["التربة قلوية"])) == []
    assert check(BY_ID["f1"], reply())
    assert summarize([{"group": "x", "failures": []}, {"group": "x", "failures": ["a"]}])["passed"] == 1
