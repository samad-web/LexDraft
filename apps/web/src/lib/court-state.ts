/**
 * The state a court sits in, read from its name ("Madras High Court",
 * "Metropolitan Magistrate Court, Chennai", "High Court of Kerala").
 * Used where the practice profile has no state (walk 11: a Chennai firm's
 * calculators opened on Maharashtra). Old city names map to today's state.
 */
const STATE_WORDS: ReadonlyArray<[string, RegExp]> = [
  ['Tamil Nadu', /\b(tamil\s*nadu|madras|chennai|madurai|coimbatore|tiruchirappalli|trichy|salem|tirunelveli|vellore)\b/i],
  ['Maharashtra', /\b(maharashtra|bombay|mumbai|pune|nagpur|aurangabad|thane|nashik)\b/i],
  ['Karnataka', /\b(karnataka|bengaluru|bangalore|mysuru|mysore|dharwad|kalaburagi|mangaluru|mangalore)\b/i],
  ['Kerala', /\b(kerala|ernakulam|kochi|cochin|thiruvananthapuram|trivandrum|kozhikode|calicut|thrissur)\b/i],
  ['Telangana', /\b(telangana|hyderabad|secunderabad|warangal)\b/i],
  ['Andhra Pradesh', /\b(andhra\s*pradesh|amaravati|vijayawada|visakhapatnam|guntur|tirupati)\b/i],
  ['Delhi', /\b(delhi|tis\s*hazari|saket|rohini|dwarka|karkardooma|patiala\s*house)\b/i],
  ['West Bengal', /\b(west\s*bengal|calcutta|kolkata|howrah|alipore)\b/i],
  ['Gujarat', /\b(gujarat|ahmedabad|surat|vadodara|rajkot|gandhinagar)\b/i],
  ['Rajasthan', /\b(rajasthan|jaipur|jodhpur|udaipur|kota)\b/i],
  ['Uttar Pradesh', /\b(uttar\s*pradesh|allahabad|prayagraj|lucknow|kanpur|noida|ghaziabad|varanasi|agra)\b/i],
  ['Madhya Pradesh', /\b(madhya\s*pradesh|jabalpur|indore|bhopal|gwalior)\b/i],
  ['Punjab', /\b(punjab|ludhiana|amritsar|jalandhar|mohali)\b/i],
  ['Haryana', /\b(haryana|gurugram|gurgaon|faridabad)\b/i],
  ['Bihar', /\b(bihar|patna)\b/i],
  ['Odisha', /\b(odisha|orissa|cuttack|bhubaneswar)\b/i],
  ['Assam', /\b(assam|gauhati|guwahati)\b/i],
  ['Jharkhand', /\b(jharkhand|ranchi)\b/i],
  ['Chhattisgarh', /\b(chhattisgarh|bilaspur|raipur)\b/i],
  ['Goa', /\b(goa|panaji|margao)\b/i],
  ['Uttarakhand', /\b(uttarakhand|nainital|dehradun)\b/i],
  ['Himachal Pradesh', /\b(himachal|shimla)\b/i],
  ['Puducherry', /\b(puducherry|pondicherry)\b/i],
];

/** The state named by one court string, if any. */
export function stateOfCourt(court: string | null | undefined): string | undefined {
  if (!court) return undefined;
  for (const [state, re] of STATE_WORDS) if (re.test(court)) return state;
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
