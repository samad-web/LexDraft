"""Eviction grounds typed in Tamil map to the same s.21(2) keys as English
(regional-languages, 2026-12-26: a Tamil brief was refused 'unknown eviction ground(s)')."""
import pytest

from src.pipelines.hrcp_eviction import classify_ground


@pytest.mark.parametrize("text, key", [
    # the phrasings from the failing test brief
    ("ஜனவரி 2026 முதல் 11 மாதங்கள் வாடகை பாக்கி ரூ. 1,98,000", "arrears_of_rent"),
    ("உரிமையாளரின் சம்மதமின்றி உள் குத்தகைக்கு விட்டது", "parted_with_possession"),
    ("குத்தகைதாரர் வாடகை செலுத்தவில்லை", "arrears_of_rent"),
    ("வாடகையைச் செலுத்தத் தவறிவிட்டார்", "arrears_of_rent"),
    ("வாடகை நிலுவை உள்ளது", "arrears_of_rent"),
    ("கடையை உள்வாடகைக்கு விட்டுள்ளார்", "parted_with_possession"),
    ("வளாகத்தை மூன்றாம் நபருக்கு ஒப்படைத்துவிட்டார்", "parted_with_possession"),
    ("குத்தகைதாரர் காலி செய்வதாக அறிவிப்பு கொடுத்தார்", "tenant_notice_to_quit"),
    ("பிரிவு 8-இன் கீழ் நிர்ணயிக்கப்பட்ட வாடகையைத் தர மறுக்கிறார்", "refuses_rent_under_s8"),
    ("நியாய வாடகை செலுத்த மறுக்கிறார்", "refuses_rent_under_s8"),
    ("அனுமதியின்றி நிரந்தரக் கட்டுமானம் எழுப்பியுள்ளார்", "structural_change"),
    ("வளாகத்தைத் தவறாகப் பயன்படுத்துகிறார், அக்கம்பக்கத்தினருக்குத் தொல்லை", "misuse"),
    ("கட்டடம் பழுதடைந்துள்ளது; இடித்து மீண்டும் கட்ட வேண்டும்", "repairs_rebuilding"),
    ("உரிமையாளரின் சொந்தத் தேவைக்கு வேண்டும்", "own_occupation"),
    ("உரிமையாளரின் மகன் வியாபாரம் தொடங்க கடை தேவை", "own_occupation"),
    ("எழுத்துப்பூர்வ வாடகை ஒப்பந்தம் இல்லை", "no_written_agreement"),
])
def test_tamil_ground(text, key):
    assert classify_ground(text) == key


def test_english_unchanged_and_unknown_still_unknown():
    assert classify_ground("Default in payment of rent for 6 months") == "arrears_of_rent"
    assert classify_ground("sub-let to a third party") == "parted_with_possession"
    assert classify_ground("குத்தகைதாரர் நல்லவர்") is None
    # 'பிரிவு 80' is not section 8
    assert classify_ground("பிரிவு 80 அறிவிப்பு") is None
