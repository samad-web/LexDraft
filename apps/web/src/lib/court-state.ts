/**
 * The state a court sits in, read from its name ("Madras High Court",
 * "Metropolitan Magistrate Court, Chennai", "High Court of Kerala").
 * Used where the practice profile has no state (walk 11: a Chennai firm's
 * calculators opened on Maharashtra). Old city names map to today's state.
 *
 * Two passes: a state named outright wins over any city ("High Court of
 * Bombay at Goa" is Goa, "Bilaspur, Himachal Pradesh" is Himachal); only
 * when no state is named do the city and court words decide. Courts that
 * serve several states say nothing about the firm's own state.
 */
const STATES: ReadonlyArray<[name: string, stateWords: RegExp, places: RegExp]> = [
  ['Tamil Nadu', /\btamil[\s-]*nadu\b/i, /\b(madras|chennai|madurai|coimbatore|tiruchirappalli|trichy|salem|tirunelveli|vellore)\b/i],
  ['Maharashtra', /\bmaharashtra\b/i, /\b(bombay|mumbai|pune|nagpur|aurangabad|thane|nashik|bandra|andheri|esplanade|mazgaon|borivali)\b/i],
  ['Karnataka', /\bkarnataka\b/i, /\b(bengaluru|bangalore|mysuru|mysore|dharwad|kalaburagi|mangaluru|mangalore)\b/i],
  ['Kerala', /\bkerala\b/i, /\b(ernakulam|kochi|cochin|thiruvananthapuram|trivandrum|kozhikode|calicut|thrissur)\b/i],
  ['Andhra Pradesh', /\bandhra[\s-]*pradesh\b/i, /\b(amaravati|vijayawada|visakhapatnam|guntur|tirupati)\b/i],
  ['Telangana', /\btelangana\b/i, /\b(hyderabad|secunderabad|warangal)\b/i],
  ['Delhi', /\bdelhi\b/i, /\b(tis\s*hazari|saket|rohini|karkardooma|patiala\s*house)\b/i],
  ['West Bengal', /\bwest[\s-]*bengal\b/i, /\b(calcutta|kolkata|howrah|alipore)\b/i],
  ['Gujarat', /\bgujarat\b/i, /\b(ahmedabad|surat|vadodara|rajkot|gandhinagar)\b/i],
  ['Rajasthan', /\brajasthan\b/i, /\b(jaipur|jodhpur|udaipur)\b/i],
  ['Uttar Pradesh', /\buttar[\s-]*pradesh\b/i, /\b(allahabad|prayagraj|lucknow|kanpur|noida|ghaziabad|varanasi|agra)\b/i],
  ['Madhya Pradesh', /\bmadhya[\s-]*pradesh\b/i, /\b(jabalpur|indore|bhopal|gwalior)\b/i],
  ['Punjab', /\bpunjab\b/i, /\b(ludhiana|amritsar|jalandhar|mohali)\b/i],
  ['Haryana', /\bharyana\b/i, /\b(gurugram|gurgaon|faridabad)\b/i],
  ['Bihar', /\bbihar\b/i, /\bpatna\b/i],
  ['Odisha', /\b(odisha|orissa)\b/i, /\b(cuttack|bhubaneswar)\b/i],
  ['Assam', /\bassam\b/i, /\b(guwahati|gauhati|kamrup|dispur)\b/i],
  ['Jharkhand', /\bjharkhand\b/i, /\branchi\b/i],
  ['Chhattisgarh', /\bchhattisgarh\b/i, /\braipur\b/i],
  ['Goa', /\bgoa\b/i, /\b(panaji|margao)\b/i],
  ['Uttarakhand', /\buttarakhand\b/i, /\b(nainital|dehradun)\b/i],
  ['Himachal Pradesh', /\bhimachal\b/i, /\bshimla\b/i],
  ['Puducherry', /\b(puducherry|pondicherry)\b/i, /$^/],
  ['Sikkim', /\bsikkim\b/i, /\bgangtok\b/i],
  ['Tripura', /\btripura\b/i, /\b(agartala|gomati)\b/i],
  ['Manipur', /\bmanipur\b/i, /\bimphal\b/i],
  ['Meghalaya', /\bmeghalaya\b/i, /\bshillong\b/i],
  ['Mizoram', /\bmizoram\b/i, /\baizawl\b/i],
  ['Nagaland', /\bnagaland\b/i, /\b(kohima|dimapur)\b/i],
  ['Arunachal Pradesh', /\barunachal\b/i, /\bitanagar\b/i],
  ['Jammu & Kashmir', /\b(jammu|kashmir)\b/i, /\bsrinagar\b/i],
  ['Ladakh', /\bladakh\b/i, /\bleh\b/i],
  ['Chandigarh', /\bchandigarh\b/i, /$^/],
  ['Andaman & Nicobar Islands', /\b(andaman|nicobar)\b/i, /\bport\s*blair\b/i],
  ['Lakshadweep', /\blakshadweep\b/i, /\bkavaratti\b/i],
  ['Dadra & Nagar Haveli and Daman & Diu', /\b(dadra|nagar\s*haveli|daman|diu)\b/i, /\bsilvassa\b/i],
];

/** Courts with more than one state (or the whole country) in their reach.
 *  Multi-bench tribunals (NCLT, DRT, ITAT, CAT) fall through to their city. */
const MULTI_STATE_DOTTED = /(gauhati|guwahati)\s+h\.\s*c\./i;
const MULTI_STATE = /\b(supreme\s*court|apex\s*court|sc\s+of\s+india|ncdrc|nclat|national\s+consumer|national\s+company\s+law\s+appellate|(ngt|national\s+green\s+tribunal)\W+principal|principal\s+bench\W+(of\s+(the\s+)?)?(ngt|national\s+green)|high\s+court\s+of\s+(gauhati|guwahati)|punjab\s*(and|&|-|\/)\s*haryana|(gauhati|guwahati)\s+(high\s+court|hc)|jammu\s*(and|&)\s*kashmir\s*(and|&)\s*ladakh)\b/i;

/** The state named by one court string, if any. */
export function stateOfCourt(court: string | null | undefined): string | undefined {
  if (!court || MULTI_STATE.test(court) || MULTI_STATE_DOTTED.test(court)) return undefined;
  for (const [state, words] of STATES) if (words.test(court)) return state;
  for (const [state, , places] of STATES) if (places.test(court)) return state;
  return undefined;
}

/** The state most of these courts sit in (ties: the first one seen). */
export function stateFromCourts(courts: ReadonlyArray<string | null | undefined>): string | undefined {
  const counts = new Map<string, number>();
  let best: string | undefined;
  for (const c of courts) {
    const s = stateOfCourt(c);
    if (!s) continue;
    const n = (counts.get(s) ?? 0) + 1;
    counts.set(s, n);
    if (!best || n > (counts.get(best) ?? 0)) best = s;
  }
  return best;
}
