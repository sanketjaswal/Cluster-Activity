// All scientific content is taken from the "Inflammation & Biomarker Story '26" unbranded CLM.
// Superscript numbers match that deck's reference list (see REFERENCES below).

export const CATEGORIES = {
  inflammatory: {
    label: 'INFLAMMATORY',
    icon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="5.4" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="2" fill="currentColor"/></svg>',
  },
  fluid: {
    label: 'FLUID',
    icon: '<svg viewBox="0 0 24 24"><path d="M12 3c3.6 4.7 6 8 6 11.2a6 6 0 0 1-12 0C6 11 8.4 7.7 12 3z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  },
  structural: {
    label: 'STRUCTURAL DAMAGE',
    icon: '<svg viewBox="0 0 24 24"><path d="M12 3.4 21.6 20H2.4z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 9.6v4.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="17.2" r="1.05" fill="currentColor"/></svg>',
  },
};

// Colours follow the OCT annotation convention used in the deck (Midena et al.):
// IRF red · SRF blue · I-HRF yellow dots · ELM orange · EZ yellow.
export const BIOMARKERS = [
  {
    key: 'irf', short: 'IRF', name: 'Intraretinal fluid', matrixLabel: 'IRF distribution',
    color: '#E3242B', text: '#FFFFFF', shownAs: 'red', category: 'fluid', max: 3,
    facts: [
      'Accumulation of IRF between the internal and external retinal layers, resulting from BRB breakdown or focally leaking microaneurysms<sup>7</sup>',
      'In DME, IRF appears as minimally reflective, round or oval-shaped spaces (cysts) within the retinal layers<sup>26</sup>',
      'The presence of large cysts correlates with greater CST, higher prevalence of retinal damage and ischaemia<sup>7</sup>',
    ],
  },
  {
    key: 'srf', short: 'SRF', name: 'Subretinal fluid', matrixLabel: 'SRF presence',
    color: '#1F3BE6', text: '#FFFFFF', shownAs: 'blue', category: 'fluid', max: 2,
    facts: [
      'Accumulation of fluid beneath the retina, caused by inadequate fluid removal or leakage from blood vessels<sup>7</sup>',
      'Present in ~25–30% of patients with DME<sup>7</sup>',
      'SRF may be associated with higher levels of inflammatory cytokines, more severe DME and chronic disease states<sup>7</sup>',
    ],
  },
  {
    key: 'elm', short: 'ELM', name: 'External limiting membrane disruption', matrixLabel: 'ELM disruption',
    color: '#F7931E', text: '#FFFFFF', shownAs: 'orange', category: 'structural', max: 1,
    facts: [
      'Innermost hyperreflective (typically thin and faint) band of the outer retinal layer<sup>34</sup>',
      'Provides structural support, helps maintain integrity of the retinal layer and acts as a barrier to macromolecules<sup>34,35</sup>',
      'ELM disruption may subsequently lead to EZ disruption, which in turn affects visual acuity<sup>34</sup>',
    ],
    note: 'In cases of DME with significant edema, visualising the EZ and ELM can be challenging; visualisation is best after fluid resolution.<sup>24</sup>',
  },
  {
    key: 'ez', short: 'EZ', name: 'Ellipsoid zone disruption', matrixLabel: 'EZ disruption',
    color: '#F5C400', text: '#0A1A3F', shownAs: 'yellow', category: 'structural', max: 1,
    facts: [
      'Second band in the outer retinal layer, posterior to ELM; the boundary between inner and outer photoreceptor segments<sup>34,36</sup>',
      'The EZ clinically defines photoreceptor integrity<sup>34</sup>',
      'The EZ consists mainly of mitochondria, enabling high levels of energy consumption in the photoreceptors; dysfunction of mitochondria leads to reduced VA<sup>34</sup>',
    ],
    note: 'In cases of DME with significant edema, visualising the EZ and ELM can be challenging; visualisation is best after fluid resolution.<sup>24</sup>',
  },
  {
    key: 'ihrf', short: 'I-HRF', name: 'Inflammatory hyperreflective retinal foci', matrixLabel: 'I-HRF',
    color: '#EEF1F6', dot: '#FFD400', text: '#0A1A3F', shownAs: 'yellow dots', category: 'inflammatory', max: 3,
    facts: [
      'Small inflammatory HRF (typically &lt;30 μm) with intermediate reflectivity and the absence of posterior shadowing<sup>32</sup>',
      'Located throughout all retinal layers; linked to neuroinflammation and activation of microglial cells<sup>27,32</sup>',
      'Correlate with pro-inflammatory cytokines (e.g. CD14, IL-1β and IL-6)<sup>27</sup>',
      'Higher numbers were associated with increased disease severity<sup>14,33</sup>',
    ],
  },
];

export const BM = Object.fromEntries(BIOMARKERS.map((b) => [b.key, b]));

export const LEVELS = [
  { id: 0, name: 'Awaiting biomarkers', color: '#6FE3D3', text: '#5B7083' },
  { id: 1, name: 'Low', color: '#F2C531', text: '#B58600' },
  { id: 2, name: 'Medium', color: '#F39A2B', text: '#D46A00' },
  { id: 3, name: 'Med High', color: '#E8602C', text: '#D2401C' },
  { id: 4, name: 'High', color: '#D6232E', text: '#C0122A' },
];

// Phenotype matrix — Midena E, et al. J Clin Med. 2025;14:7893 (ref 14).
export const CLUSTERS = [
  {
    id: 1, header: '#8ECAC0', dist: 'central', distLabel: 'Mainly central',
    profile: { irf: 1, srf: 0, elm: 0, ez: 0, ihrf: 1 },
    headline: 'Mainly central IRF, no SRF and an intact outer retina',
    insights: [
      'Cluster 1 shows mainly central IRF and the lowest I-HRF grade of the four phenotypes, with no SRF and no ELM or EZ disruption.<sup>14</sup>',
      'Phenotyping patients may support more personalised disease management to help prevent vision loss.<sup>14</sup>',
    ],
  },
  {
    id: 2, header: '#62AB9C', dist: 'peripheral', distLabel: 'Mainly peripheral',
    profile: { irf: 2, srf: 0, elm: 0, ez: 0, ihrf: 2 },
    headline: 'May require early therapeutic intervention to prevent progression',
    insights: [
      'Cluster 2 presents with localised microvascular dysfunction and limited neuroretinal damage.<sup>14</sup>',
      'The identification of cluster 2, characterised by increased IRF volume and a more peripheral IRF distribution, <b>before the onset of structural damage</b>, may help define a therapeutic window of opportunity.<sup>14</sup>',
    ],
  },
  {
    id: 3, header: '#3B8A93', dist: 'both', distLabel: 'Central & peripheral',
    profile: { irf: 2, srf: 1, elm: 0, ez: 1, ihrf: 3 },
    headline: 'Visible and distinct signs of inflammation',
    insights: [
      'Cluster 3 may require <b>prompt and aggressive treatment</b> to preserve visual function.<sup>14†</sup>',
      'Clusters 3 and 4 have visible signs suggestive of inflammatory DME phenotypes. They can be visually identified by looking at SRF presence or EZ or ELM disruption.<sup>14</sup>',
    ],
  },
  {
    id: 4, header: '#2C6670', dist: 'both', distLabel: 'Central & peripheral',
    profile: { irf: 3, srf: 2, elm: 1, ez: 1, ihrf: 3 },
    headline: 'Visible and distinct signs of inflammation',
    insights: [
      'Cluster 4 likely represents more advanced stages of DME with <b>marked visual impairment</b> and <b>unpredictable treatment response</b>.<sup>14†</sup>',
      'Clusters 3 and 4 have visible signs suggestive of inflammatory DME phenotypes. They can be visually identified by looking at SRF presence or EZ or ELM disruption.<sup>14</sup>',
    ],
  },
];

// Elevated mediators in DME (deck slide 5, refs 1,2,5,6) — used as the "chemistry" floating in the tube.
export const MEDIATORS = [
  { name: 'ICAM-1', color: '#3A56B8', group: 'Pro-inflammatory' },
  { name: 'MCP-1', color: '#F29CC8', group: 'Pro-inflammatory' },
  { name: 'TNF-α', color: '#3FA7DB', group: 'Pro-inflammatory' },
  { name: 'IL-1β', color: '#A9BD4E', group: 'Pro-inflammatory' },
  { name: 'IL-6', color: '#8DAE3C', group: 'Pro-inflammatory' },
  { name: 'Ang-2', color: '#2B2D33', group: 'Vasogenic' },
  { name: 'VEGF', color: '#F07C1E', group: 'Vasogenic' },
];

export const zeroCounts = () => ({ irf: 0, srf: 0, elm: 0, ez: 0, ihrf: 0 });
export const total = (c) => Object.values(c).reduce((a, b) => a + b, 0);

// The decoder rule (exact match against the matrix) lives in config.js → classify().
export const FOOTNOTES = {
  detect: '*‘Detect inflammation’ refers to recognition of OCT biomarker patterns associated with an inflammatory phenotype in DME; findings should be interpreted alongside the full clinical picture.',
  rwe: 'Real-world evidence is collected outside of clinical trials and has inherent limitations including a lesser ability to control for confounding factors.',
  treat: '†Detailed information on treatment type, duration, or intensity was not included in this analysis, since a stratified analysis comparing therapy types or treatment intensity across the identified clusters was beyond the scope of this work.',
  key: 'Key: “–” indicates absence of the biomarker. “+” indicates presence of the biomarker, with additional plus signs (++, +++) reflecting increasing levels or prominence of that biomarker.',
  abbr: 'BRB, blood–retinal barrier; CST, central subfield thickness; DME, diabetic macular edema; ELM, external limiting membrane; EZ, ellipsoid zone; I-HRF, inflammatory hyperreflective retinal foci; IRF, intraretinal fluid; OCT, optical coherence tomography; SRF, subretinal fluid; VA, visual acuity.',
};

export const REFERENCES = {
  1: 'Urias GA, et al. Vis Research. 2017;139:221–227.',
  2: 'Bahrami B, et al. Diabetologia. 2016;59:1594–1608.',
  5: 'Scholl S, et al. Eur J Ophthalmol. 2011;21:S10–S19.',
  6: 'Vujosevic S, et al. Surv Ophthalmol. 2024;69:870–881.',
  7: 'Munk MR, et al. Int J Mol Sci. 2022;23:7585.',
  14: 'Midena E, et al. J Clin Med. 2025;14:7893.',
  24: 'Sen S, et al. J Pers Med. 2021;11:449.',
  26: 'Schmidt-Erfurth U, et al. Ophthalmologica. 2017;237:185–222.',
  27: 'Munk MR, et al. Int J Mol Sci. 2022;23:7585.',
  31: 'Midena E, et al. J Clin Med. 2023;12:2134.',
  32: 'Frizziero L, et al. J Clin Med. 2025;14:3021.',
  33: 'Schreur V, et al. Retina. 2020;40:1565–1573.',
  34: 'Mishra N, et al. Ann Natl Acad Med Sci (India). 2022;58:119–124.',
  35: 'Saxena S, et al. Int J Retin Vitr. 2021;7:16.',
  36: 'Liu H, et al. Exp Ther Med. 2018;15:890–896.',
};

// Leave empty until the activity gets its own approved job code.
export const JOB_CODE = '';

// Small seeded RNG (mulberry32) so procedural art is stable between runs.
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
