import { tr } from '../i18n';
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
  { tag: 'BIRT', label: tr('Naissance'), cat: tr('Naissance'), icon: '✱' },
  { tag: 'CHR', label: tr('Baptême (chrétien)'), cat: tr('Religieux'), icon: '✚' },
  { tag: 'BAPM', label: tr('Baptême'), cat: tr('Religieux'), icon: '✚' },
  { tag: 'ADOP', label: tr('Adoption'), cat: tr('Naissance') },
  { tag: 'DEAT', label: tr('Décès'), cat: tr('Décès'), icon: '✝' },
  { tag: 'BURI', label: tr('Inhumation'), cat: tr('Décès'), icon: '⚱' },
  { tag: 'CREM', label: tr('Crémation'), cat: tr('Décès'), icon: '⚱' },
  { tag: 'PROB', label: tr('Succession'), cat: tr('Décès') },
  { tag: 'WILL', label: tr('Testament'), cat: tr('Juridique') },
  { tag: 'CONF', label: tr('Confirmation'), cat: tr('Religieux') },
  { tag: 'FCOM', label: tr('Première communion'), cat: tr('Religieux') },
  { tag: 'ORDN', label: tr('Ordination'), cat: tr('Religieux') },
  { tag: 'BARM', label: tr('Bar mitzvah'), cat: tr('Religieux') },
  { tag: 'BASM', label: tr('Bat mitzvah'), cat: tr('Religieux') },
  { tag: 'BLES', label: tr('Bénédiction'), cat: tr('Religieux') },
  { tag: 'RELI', label: tr('Religion'), cat: tr('Religieux'), valued: true },
  { tag: 'OCCU', label: tr('Profession'), cat: tr('Vie'), valued: true, icon: '⚒' },
  { tag: 'EDUC', label: tr('Formation'), cat: tr('Vie'), valued: true },
  { tag: 'GRAD', label: tr('Diplôme'), cat: tr('Vie'), valued: true },
  { tag: 'RETI', label: tr('Retraite'), cat: tr('Vie') },
  { tag: 'RESI', label: tr('Domicile'), cat: tr('Domicile'), icon: '⌂' },
  { tag: 'CENS', label: tr('Recensement'), cat: tr('Domicile') },
  { tag: 'EMIG', label: tr('Émigration'), cat: tr('Domicile') },
  { tag: 'IMMI', label: tr('Immigration'), cat: tr('Domicile') },
  { tag: 'NATU', label: tr('Naturalisation'), cat: tr('Juridique') },
  { tag: 'NATI', label: tr('Nationalité'), cat: tr('Juridique'), valued: true },
  { tag: '_MILT', label: tr('Service militaire'), cat: tr('Militaire') },
  { tag: '_MDCL', label: tr('Information médicale'), cat: tr('Vie'), valued: true },
  { tag: 'DSCR', label: tr('Description physique'), cat: tr('Vie'), valued: true },
  { tag: 'TITL', label: tr('Titre de noblesse'), cat: tr('Vie'), valued: true },
  { tag: 'SSN', label: tr("N° d'identification"), cat: tr('Juridique'), valued: true },
  { tag: 'EVEN', label: tr('Autre événement'), cat: tr('Général') },
  { tag: 'FACT', label: tr('Fait'), cat: tr('Général'), valued: true },
  // family events
  { tag: 'MARR', label: tr('Mariage'), cat: tr('Famille'), fam: true, icon: '⚭' },
  { tag: 'ENGA', label: tr('Fiançailles'), cat: tr('Famille'), fam: true },
  { tag: 'MARB', label: tr('Publication des bans'), cat: tr('Famille'), fam: true },
  { tag: 'MARC', label: tr('Contrat de mariage'), cat: tr('Famille'), fam: true },
  { tag: 'MARL', label: tr('Licence de mariage'), cat: tr('Famille'), fam: true },
  { tag: 'DIV', label: tr('Divorce'), cat: tr('Famille'), fam: true },
  { tag: 'DIVF', label: tr('Demande de divorce'), cat: tr('Famille'), fam: true },
  { tag: 'ANUL', label: tr('Annulation'), cat: tr('Famille'), fam: true },
  { tag: '_SEPR', label: tr('Séparation'), cat: tr('Famille'), fam: true },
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
  married: tr('Marié(e)s'),
  partner: tr('Partenaires'),
  engaged: tr('Fiancé(e)s'),
  divorced: tr('Divorcé(e)s'),
  separated: tr('Séparé(e)s'),
  widowed: tr('Veuf / veuve'),
  unknown: tr('Relation inconnue'),
};
