/**
 * {{court_language}} for WhatsApp messages (whatsapp-nurture-v2.md): the
 * language the lead's district courts work in, guessed from the city or state
 * they gave. Unknown places get a phrase that still reads well:
 * "drafts in English and your court's language". Pure.
 */

export const UNKNOWN_COURT_LANGUAGE = "your court's language";

const PLACES: Record<string, string[]> = {
  Tamil: [
    'tamil nadu', 'tamilnadu', 'chennai', 'madras', 'coimbatore', 'kovai', 'madurai', 'tiruchirappalli', 'trichy', 'tiruchi', 'salem',
    'tirunelveli', 'vellore', 'erode', 'thoothukudi', 'tuticorin', 'thanjavur', 'tanjore', 'dindigul', 'kanchipuram', 'kancheepuram',
    'tiruppur', 'tirupur', 'nagercoil', 'kanyakumari', 'karur', 'hosur', 'cuddalore', 'kumbakonam', 'pudukkottai', 'sivakasi',
    'namakkal', 'villupuram', 'viluppuram', 'ooty', 'udhagamandalam', 'tiruvallur', 'chengalpattu', 'tambaram', 'virudhunagar',
    'ramanathapuram', 'theni', 'krishnagiri', 'dharmapuri', 'nagapattinam', 'tiruvannamalai', 'sivaganga', 'perambalur', 'ariyalur',
  ],
  Malayalam: [
    'kerala', 'kochi', 'cochin', 'ernakulam', 'thiruvananthapuram', 'trivandrum', 'kozhikode', 'calicut', 'thrissur', 'trichur',
    'kollam', 'kannur', 'alappuzha', 'alleppey', 'palakkad', 'kottayam', 'malappuram', 'pathanamthitta', 'idukki', 'wayanad', 'kasaragod',
  ],
  Kannada: [
    'karnataka', 'bengaluru', 'bangalore', 'mysuru', 'mysore', 'mangaluru', 'mangalore', 'hubli', 'hubballi', 'dharwad', 'belagavi',
    'belgaum', 'kalaburagi', 'gulbarga', 'davangere', 'davanagere', 'ballari', 'bellary', 'shivamogga', 'shimoga', 'tumakuru', 'tumkur',
    'udupi', 'hassan', 'mandya', 'bidar', 'vijayapura', 'bijapur', 'raichur', 'chitradurga',
  ],
  Telugu: [
    'andhra pradesh', 'telangana', 'hyderabad', 'secunderabad', 'warangal', 'vijayawada', 'visakhapatnam', 'vizag', 'guntur', 'nellore',
    'tirupati', 'kurnool', 'kakinada', 'rajahmundry', 'rajamahendravaram', 'karimnagar', 'nizamabad', 'amaravati', 'anantapur',
    'anantapuramu', 'kadapa', 'ongole', 'eluru', 'khammam', 'srikakulam', 'vizianagaram', 'mahabubnagar', 'nalgonda',
  ],
  Marathi: [
    'maharashtra', 'mumbai', 'bombay', 'pune', 'nagpur', 'nashik', 'aurangabad', 'chhatrapati sambhajinagar', 'thane', 'solapur',
    'kolhapur', 'amravati', 'navi mumbai', 'kalyan', 'sangli', 'satara', 'latur', 'ahmednagar', 'jalgaon', 'akola', 'nanded', 'ratnagiri',
  ],
  Gujarati: ['gujarat', 'ahmedabad', 'surat', 'vadodara', 'baroda', 'rajkot', 'gandhinagar', 'bhavnagar', 'jamnagar', 'junagadh', 'anand', 'bharuch', 'mehsana'],
  Punjabi: ['punjab', 'ludhiana', 'amritsar', 'jalandhar', 'patiala', 'bathinda', 'mohali', 'pathankot', 'hoshiarpur', 'moga', 'firozpur'],
  Bengali: ['west bengal', 'kolkata', 'calcutta', 'howrah', 'durgapur', 'asansol', 'siliguri', 'bardhaman', 'burdwan', 'kharagpur', 'haldia'],
  Odia: ['odisha', 'orissa', 'bhubaneswar', 'cuttack', 'rourkela', 'puri', 'berhampur', 'brahmapur', 'sambalpur', 'balasore', 'baripada'],
  Hindi: [
    'delhi', 'new delhi', 'noida', 'greater noida', 'gurugram', 'gurgaon', 'faridabad', 'ghaziabad', 'lucknow', 'kanpur', 'varanasi',
    'prayagraj', 'allahabad', 'agra', 'meerut', 'aligarh', 'bareilly', 'gorakhpur', 'moradabad', 'jhansi', 'mathura', 'jaipur', 'jodhpur',
    'udaipur', 'kota', 'ajmer', 'bikaner', 'bhopal', 'indore', 'gwalior', 'jabalpur', 'ujjain', 'sagar', 'rewa', 'patna', 'gaya',
    'muzaffarpur', 'bhagalpur', 'ranchi', 'jamshedpur', 'dhanbad', 'bokaro', 'raipur', 'bilaspur', 'durg', 'bhilai', 'dehradun',
    'haridwar', 'nainital', 'haldwani', 'shimla', 'dharamshala', 'rohtak', 'hisar', 'panipat', 'karnal', 'ambala', 'sonipat',
    'uttar pradesh', 'madhya pradesh', 'rajasthan', 'bihar', 'jharkhand', 'chhattisgarh', 'uttarakhand', 'haryana', 'himachal pradesh',
  ],
};

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]+/g, ' ').trim();

// Longest place first, so "navi mumbai" and "new delhi" win over shorter names inside them.
const INDEX: Array<{ place: string; language: string }> = Object.entries(PLACES)
  .flatMap(([language, places]) => places.map((place) => ({ place, language })))
  .sort((a, b) => b.place.length - a.place.length);

/** "Chennai" -> "Tamil"; "Kochi, Kerala" -> "Malayalam"; unknown -> "your court's language". */
export function courtLanguage(city: string | null | undefined): string {
  const c = ` ${norm(city ?? '')} `;
  if (!c.trim()) return UNKNOWN_COURT_LANGUAGE;
  return INDEX.find((x) => c.includes(` ${x.place} `))?.language ?? UNKNOWN_COURT_LANGUAGE;
}
