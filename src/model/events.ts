// Catalogue of supported GEDCOM event / attribute types with French labels.

export interface EventType {
  tag: string;
  label: string;
  cat: string;
  /** true if the event carries a value (occupation title, religion name...) */
  valued?: boolean;
  /** family event (MARR, DIV...) */
  fam?: boolean;
  icon?: string;
}

export const EVENT_TYPES: EventType[] = [
  { tag: 'BIRT', label: 'Naissance', cat: 'Naissance', icon: '✱' },
  { tag: 'CHR', label: 'Baptême (chrétien)', cat: 'Religieux', icon: '✚' },
  { tag: 'BAPM', label: 'Baptême', cat: 'Religieux', icon: '✚' },
  { tag: 'ADOP', label: 'Adoption', cat: 'Naissance' },
  { tag: 'DEAT', label: 'Décès', cat: 'Décès', icon: '✝' },
  { tag: 'BURI', label: 'Inhumation', cat: 'Décès', icon: '⚱' },
  { tag: 'CREM', label: 'Crémation', cat: 'Décès', icon: '⚱' },
  { tag: 'PROB', label: 'Succession', cat: 'Décès' },
  { tag: 'WILL', label: 'Testament', cat: 'Juridique' },
  { tag: 'CONF', label: 'Confirmation', cat: 'Religieux' },
  { tag: 'FCOM', label: 'Première communion', cat: 'Religieux' },
  { tag: 'ORDN', label: 'Ordination', cat: 'Religieux' },
  { tag: 'BARM', label: 'Bar mitzvah', cat: 'Religieux' },
  { tag: 'BASM', label: 'Bat mitzvah', cat: 'Religieux' },
  { tag: 'BLES', label: 'Bénédiction', cat: 'Religieux' },
  { tag: 'RELI', label: 'Religion', cat: 'Religieux', valued: true },
  { tag: 'OCCU', label: 'Profession', cat: 'Vie', valued: true, icon: '⚒' },
  { tag: 'EDUC', label: 'Formation', cat: 'Vie', valued: true },
  { tag: 'GRAD', label: 'Diplôme', cat: 'Vie', valued: true },
  { tag: 'RETI', label: 'Retraite', cat: 'Vie' },
  { tag: 'RESI', label: 'Domicile', cat: 'Domicile', icon: '⌂' },
  { tag: 'CENS', label: 'Recensement', cat: 'Domicile' },
  { tag: 'EMIG', label: 'Émigration', cat: 'Domicile' },
  { tag: 'IMMI', label: 'Immigration', cat: 'Domicile' },
  { tag: 'NATU', label: 'Naturalisation', cat: 'Juridique' },
  { tag: 'NATI', label: 'Nationalité', cat: 'Juridique', valued: true },
  { tag: '_MILT', label: 'Service militaire', cat: 'Militaire' },
  { tag: '_MDCL', label: 'Information médicale', cat: 'Vie', valued: true },
  { tag: 'DSCR', label: 'Description physique', cat: 'Vie', valued: true },
  { tag: 'TITL', label: 'Titre de noblesse', cat: 'Vie', valued: true },
  { tag: 'SSN', label: "N° d'identification", cat: 'Juridique', valued: true },
  { tag: 'EVEN', label: 'Autre événement', cat: 'Général' },
  { tag: 'FACT', label: 'Fait', cat: 'Général', valued: true },
  // family events
  { tag: 'MARR', label: 'Mariage', cat: 'Famille', fam: true, icon: '⚭' },
  { tag: 'ENGA', label: 'Fiançailles', cat: 'Famille', fam: true },
  { tag: 'MARB', label: 'Publication des bans', cat: 'Famille', fam: true },
  { tag: 'MARC', label: 'Contrat de mariage', cat: 'Famille', fam: true },
  { tag: 'MARL', label: 'Licence de mariage', cat: 'Famille', fam: true },
  { tag: 'DIV', label: 'Divorce', cat: 'Famille', fam: true },
  { tag: 'DIVF', label: 'Demande de divorce', cat: 'Famille', fam: true },
  { tag: 'ANUL', label: 'Annulation', cat: 'Famille', fam: true },
  { tag: '_SEPR', label: 'Séparation', cat: 'Famille', fam: true },
];

const BY_TAG = new Map(EVENT_TYPES.map((t) => [t.tag, t]));
export const PERSON_EVENT_TAGS = new Set(EVENT_TYPES.filter((t) => !t.fam).map((t) => t.tag));
export const FAMILY_EVENT_TAGS = new Set(EVENT_TYPES.filter((t) => t.fam).map((t) => t.tag));

export function eventLabel(tag: string, label?: string): string {
  if ((tag === 'EVEN' || tag === 'FACT') && label) return label;
  return BY_TAG.get(tag)?.label ?? (label || tag);
}
export function eventType(tag: string): EventType | undefined {
  return BY_TAG.get(tag);
}

export const REL_LABELS: Record<string, string> = {
  married: 'Marié(e)s',
  partner: 'Partenaires',
  engaged: 'Fiancé(e)s',
  divorced: 'Divorcé(e)s',
  separated: 'Séparé(e)s',
  widowed: 'Veuf / veuve',
  unknown: 'Relation inconnue',
};
