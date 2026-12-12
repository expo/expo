import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DOCS_ROOT = fileURLToPath(new URL('../', import.meta.url));
const PAGES_DIR = path.join(DOCS_ROOT, 'pages');
const GENERATED_LATEST_DIR = path.join(PAGES_DIR, 'versions', 'latest');
const SKILLS_DATA_FILE = path.join(
  DOCS_ROOT,
  'ui/components/ExpoSkillsTable/data/expo-skills.json'
);

const RELATED_SKILLS = /<RelatedSkills\b[\S\s]*?\/>/g;
const NAMES_PROP = /names={\[([^\]]*)]}/;
const QUOTED_STRING = /'([^']+)'|"([^"]+)"/g;
const INLINE_CODE = /`([^`]+)`/g;
const SKILL_COLUMN_HEADER = 'Skill used';

interface SkillReference {
  file: string;
  line: number;
  name: string;
}

function listMdxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && full !== GENERATED_LATEST_DIR) {
      out.push(...listMdxFiles(full));
    } else if (entry.name.endsWith('.mdx')) {
      out.push(full);
    }
  }
  return out;
}

function tableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map(cell => cell.trim());
}

function relatedSkillsReferences(file: string, content: string): SkillReference[] {
  const references: SkillReference[] = [];
  for (const block of content.matchAll(RELATED_SKILLS)) {
    const line = content.slice(0, block.index).split('\n').length;
    const names = block[0].match(NAMES_PROP)?.[1] ?? '';
    for (const quoted of names.matchAll(QUOTED_STRING)) {
      references.push({ file, line, name: quoted[1] ?? quoted[2] });
    }
  }
  return references;
}

function skillColumnReferences(file: string, content: string): SkillReference[] {
  const references: SkillReference[] = [];
  let skillColumn = -1;
  content.split('\n').forEach((text, index) => {
    if (!text.trimStart().startsWith('|')) {
      skillColumn = -1;
      return;
    }
    const cells = tableCells(text);
    if (skillColumn === -1) {
      skillColumn = cells.indexOf(SKILL_COLUMN_HEADER);
      return;
    }
    for (const code of (cells[skillColumn] ?? '').matchAll(INLINE_CODE)) {
      references.push({ file, line: index + 1, name: code[1] });
    }
  });
  return references;
}

function collectSkillReferences(): SkillReference[] {
  return listMdxFiles(PAGES_DIR).flatMap(file => {
    const relFile = path.relative(DOCS_ROOT, file);
    const content = fs.readFileSync(file, 'utf8');
    return [
      ...relatedSkillsReferences(relFile, content),
      ...skillColumnReferences(relFile, content),
    ];
  });
}

describe('Expo Skills named in docs pages', () => {
  const { skills } = JSON.parse(fs.readFileSync(SKILLS_DATA_FILE, 'utf8')) as {
    skills: { name: string }[];
  };
  const syncedSkillNames = new Set(skills.map(skill => skill.name));
  const references = collectSkillReferences();

  it('finds RelatedSkills names and "Skill used" table cells (guards against a vacuous pass)', () => {
    expect(references.length).toBeGreaterThan(20);
  });

  it('every named skill exists in the synced expo-skills.json, so a skill removed from expo/skills fails here', () => {
    const report = references
      .filter(reference => !syncedSkillNames.has(reference.name))
      .map(reference => `${reference.file}:${reference.line}  ${reference.name}`)
      .join('\n');
    expect(report).toBe('');
  });
});
