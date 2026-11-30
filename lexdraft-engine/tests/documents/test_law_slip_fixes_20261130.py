"""Law slips found while writing the public format pages (owner OK 2026-11-30).

Each test pins the corrected wording in the shipped template so a later edit
cannot bring the old slip back. The golden tests cover the full rendered text.
"""

import re
import zipfile
from pathlib import Path

SHARED = Path(__file__).resolve().parents[2] / "templates" / "shared"


def _text(name: str) -> str:
    xml = zipfile.ZipFile(SHARED / f"{name}.docx").read("word/document.xml").decode("utf8")
    return re.sub(r"<[^>]+>", "", xml)


def test_indigent_fraudulent_disposal_cites_order_33_rule_5c():
    text = _text("indigent_application")
    assert "Order XXXIII Rule 5(c) CPC" in text
    assert "Rule 5(e)" not in text


def test_summary_suit_summons_for_judgment_follows_appearance():
    text = _text("summary_suit")
    assert "If the defendant enters an appearance, the plaintiff shall thereafter serve" in text
    assert "Order XXXVII Rule 3(4) CPC" in text
    assert "Upon institution" not in text


def test_dissolution_deed_stamp_note_is_not_tied_to_tamil_nadu():
    text = _text("dissolution_deed")
    assert "stamp law of the State in which this deed is executed" in text
    assert "as applicable in Tamil Nadu" not in text
