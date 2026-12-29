/**
 * WhatsApp templates for the sales team's own meetings (sales-team.md, Phase 2):
 * the buttons on a meeting (Send confirmation, Send reminder, On my way) and
 * "Introduce yourself" on a lead that changed hands. English and Tamil.
 *
 * Same rules as the nurture v2 templates (templates-v2.ts header):
 *  - UTILITY only: about the person's own demo, nothing promotional;
 *  - named variables only, never the first or last thing in the body;
 *  - no links in the body (a video call says "join with the link we sent");
 *  - footer "DifAi by Sirah Digital", button text <= 25, at most 2 URL buttons.
 *
 * A Tamil copy has the key `<key>_ta`, Meta language 'ta' and its own Wasi
 * name (`difai_<key>_ta`): Wasi sends a template by name, so the name alone
 * picks the language. The sender (services/sales-team/visits.ts) uses the
 * Tamil copy when crm_leads.language = 'ta'.
 *
 * demo_keep_open (v2, "keep the request open?") already covers "keep the
 * file open": it is reused, and only its Tamil copy is added here.
 *
 * Seeded once (claim platform_settings 'sales_seeded_team_templates'), never
 * overwritten, never submitted to Meta by the seed: the owner submits them
 * with `nurture-v2-submit --keys ...` when ready.
 */
import type { SalesTemplateButton } from '@lexdraft/types';
import { db } from '../../db/client';
import { logger } from '../../logger';
import { v2Template, type V2Template } from './templates-v2';

export const SEED_SALES_TEAM = 'sales_team';
export const SEEDED_SALES_TEAM_KEY = 'sales_seeded_team_templates';

export interface SalesTeamTemplate extends V2Template {
  /** Meta language code. */
  language: 'en' | 'ta';
}

/** The buttons' templates (English keys; the Tamil copy is `${key}_ta`). */
export const SALES_TEAM_KEYS = ['visit_confirmed', 'meeting_reminder', 'visit_on_my_way', 'rep_changed'] as const;
export type SalesTeamTemplateKey = (typeof SALES_TEAM_KEYS)[number];

const UTIL_FOOTER = 'DifAi by Sirah Digital';
const S = { name: 'Selvaraj', rep: 'Karthik', date: 'Mon, 5 Jan', time: '11:00 am' };

function util(t: Omit<SalesTeamTemplate, 'category' | 'footer' | 'wasiName' | 'videoKey' | 'buttons'> & { buttons?: SalesTemplateButton[] }): SalesTeamTemplate {
  return { ...t, wasiName: `difai_${t.key}`, category: 'UTILITY', footer: UTIL_FOOTER, videoKey: null, buttons: t.buttons ?? [] };
}

const keepOpen = v2Template('demo_keep_open');
const keepOpenUrl = keepOpen?.buttons.find((b) => b.type === 'URL');

export const SALES_TEAM_TEMPLATES: SalesTeamTemplate[] = [
  // ---- Send confirmation (a visit was booked) -------------------------------
  util({
    key: 'visit_confirmed', name: 'Sales · visit booked · confirmation', language: 'en', planIds: ['sales.visit_confirmed'],
    samples: { name: S.name, date: S.date, time: S.time, rep: S.rep },
    body: 'Hi {{name}}, your DifAi demo is booked for {{date}} at {{time}}. {{rep}} from DifAi will come to your office.\n\n'
      + 'Need another time? Just reply here.',
  }),
  util({
    key: 'visit_confirmed_ta', name: 'Sales · visit booked · confirmation (Tamil)', language: 'ta', planIds: ['sales.visit_confirmed'],
    samples: { name: S.name, date: S.date, time: S.time, rep: S.rep },
    body: 'வணக்கம் {{name}}, உங்கள் DifAi டெமோ பதிவு செய்யப்பட்டுள்ளது.\n\n'
      + 'நாள்: {{date}}\nநேரம்: {{time}}\n\n'
      + 'DifAi குழுவைச் சேர்ந்த {{rep}} உங்கள் அலுவலகத்திற்கு நேரில் வருவார். வேறு நேரம் வேண்டுமென்றால், இங்கே பதில் அனுப்புங்கள்.',
  }),

  // ---- Send reminder (about 15 minutes before) --------------------------------
  util({
    key: 'meeting_reminder', name: 'Sales · meeting in 15 minutes', language: 'en', planIds: ['sales.meeting_reminder'],
    samples: { name: S.name, rep: S.rep },
    body: 'Hi {{name}}, your DifAi demo with {{rep}} starts in about 15 minutes.\n\n'
      + 'If it is a video call, please join with the link we sent you. Running late? Just reply here.',
  }),
  util({
    key: 'meeting_reminder_ta', name: 'Sales · meeting in 15 minutes (Tamil)', language: 'ta', planIds: ['sales.meeting_reminder'],
    samples: { name: S.name, rep: S.rep },
    body: 'வணக்கம் {{name}}, {{rep}} உடனான உங்கள் DifAi டெமோ இன்னும் சுமார் 15 நிமிடங்களில் தொடங்கும்.\n\n'
      + 'வீடியோ அழைப்பு என்றால், நாங்கள் அனுப்பிய லிங்க் மூலம் இணையுங்கள். தாமதமானால், இங்கே பதில் அனுப்புங்கள்.',
  }),

  // ---- On my way (visits) -------------------------------------------------------
  util({
    key: 'visit_on_my_way', name: 'Sales · visit · on my way', language: 'en', planIds: ['sales.visit_on_my_way'],
    samples: { name: S.name, rep: S.rep, time: S.time },
    body: 'Hi {{name}}, {{rep}} from DifAi is on the way to your office and will reach around {{time}}.\n\n'
      + 'Need a few more minutes? Just reply here.',
  }),
  util({
    key: 'visit_on_my_way_ta', name: 'Sales · visit · on my way (Tamil)', language: 'ta', planIds: ['sales.visit_on_my_way'],
    samples: { name: S.name, rep: S.rep, time: S.time },
    body: 'வணக்கம் {{name}}, DifAi குழுவைச் சேர்ந்த {{rep}} உங்கள் அலுவலகத்திற்கு வந்துகொண்டிருக்கிறார்.\n\n'
      + '{{time}} அளவில் வந்து சேர்வார். இன்னும் சில நிமிடங்கள் தேவைப்பட்டால், இங்கே பதில் அனுப்புங்கள்.',
  }),

  // ---- Introduce yourself (the lead has a new person) --------------------------
  util({
    key: 'rep_changed', name: 'Sales · new person for the lead', language: 'en', planIds: ['sales.rep_changed'],
    samples: { name: S.name, rep: S.rep },
    body: 'Hi {{name}}, from now on {{rep}} from the DifAi team will look after your demo and any questions.\n\n'
      + 'You can reply here any time.',
  }),
  util({
    key: 'rep_changed_ta', name: 'Sales · new person for the lead (Tamil)', language: 'ta', planIds: ['sales.rep_changed'],
    samples: { name: S.name, rep: S.rep },
    body: 'வணக்கம் {{name}}, இனிமேல் உங்கள் டெமோவையும் கேள்விகளையும் DifAi குழுவைச் சேர்ந்த {{rep}} கவனித்துக்கொள்வார்.\n\n'
      + 'எப்போது வேண்டுமானாலும் இங்கே பதில் அனுப்புங்கள்.',
  }),

  // ---- Keep the file open: demo_keep_open (v2) is reused; Tamil copy only --------
  util({
    key: 'demo_keep_open_ta', name: 'Demo · missed, day 7 · keep the request open? (Tamil)', language: 'ta', planIds: ['missed.3'],
    samples: { name: S.name },
    body: 'வணக்கம் {{name}}, உங்களுக்கு இன்னும் DifAi டெமோ காட்ட முடியவில்லை. உங்கள் டெமோ கோரிக்கையைத் திறந்தே வைத்திருக்கலாமா?\n\n'
      + '"திறந்தே வையுங்கள்" என்பதைத் தட்டினால், உங்களுக்கு நேரம் கிடைக்கும்போது நாங்கள் அழைப்போம். அல்லது கீழே உள்ள பட்டன் மூலம் நீங்களே ஒரு நேரத்தைத் தேர்வு செய்யலாம். '
      + 'இப்போது வசதியாக இல்லையென்றால், பரவாயில்லை.',
    buttons: [
      { type: 'QUICK_REPLY', text: 'திறந்தே வையுங்கள்' },
      { type: 'QUICK_REPLY', text: 'மூடிவிடுங்கள்' },
      ...(keepOpenUrl && keepOpenUrl.type === 'URL'
        ? [{ type: 'URL' as const, text: 'நேரம் தேர்வு செய்யுங்கள்', url: keepOpenUrl.url.replace('utm_campaign=demo_keep_open', 'utm_campaign=demo_keep_open_ta') }]
        : []),
    ],
  }),
];

export const SALES_TEAM_TEMPLATE_KEYS = new Set(SALES_TEAM_TEMPLATES.map((t) => t.key));
export const salesTeamTemplate = (key: string) => SALES_TEAM_TEMPLATES.find((t) => t.key === key) ?? null;

let seeded = false;

/**
 * Inserts the templates above once (claim row + ON CONFLICT DO NOTHING, as
 * ensureDefaultsV2 does). No Wasi name is set: they are not on Meta yet, so
 * the status sync leaves them alone until the owner submits them.
 */
export async function ensureSalesTeamTemplates(): Promise<void> {
  if (seeded) return;
  const sql = db();
  if (!sql) return;
  try {
    await sql.begin(async (tx) => {
      const [claimed] = await tx`insert into platform_settings (key, value)
        values (${SEEDED_SALES_TEAM_KEY}, ${tx.json({ at: new Date().toISOString(), templates: SALES_TEAM_TEMPLATES.length } as never)})
        on conflict (key) do nothing returning key`;
      if (!claimed) return;
      for (const t of SALES_TEAM_TEMPLATES) {
        await tx`insert into crm_message_templates (key, name, body, category, footer, buttons, samples, seed_key, active, language)
          values (${t.key}, ${t.name}, ${t.body}, ${t.category}, ${t.footer}, ${tx.json(t.buttons as never)}, ${tx.json(t.samples as never)},
                  ${SEED_SALES_TEAM}, true, ${t.language})
          on conflict (key) do nothing`;
      }
    });
    seeded = true;
  } catch (err) {
    logger.error({ err }, 'sales: seeding the sales team templates failed');
  }
}

/** Tests only. */
export function resetSalesTeamSeedMemo() { seeded = false; }
