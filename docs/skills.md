# Skills: Humanizer, Paraphraser, Anti-AI Writer

The three uploaded Claude skills are recovered from the user's upload folder and stored in the repository at the
recommended paths, without changing any original file:

- `skills/humanizer/SKILL.md` — the Humanizer (source copy of the uploaded `SKILL (1).md`).
- `skills/paraphraser/SKILL.md` — the Paraphraser (source copy of the uploaded `SKILL.md`).
- `skills/anti-ai-writer/SKILL.md` + `skills/anti-ai-writer/blacklisted-words.md` — the Anti-AI Writer (from
  `anti-ai-writer-main.zip`; the skill references the banned-words list relatively, so both files live together).

## What each skill is

- **Humanizer** (`skills/humanizer/SKILL.md`) — rewrites AI-sounding text so it reads like the writer, without
  changing what it says. It works through its patterns from Wikipedia's ["Signs of AI writing"](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing)
  (WikiProject AI Cleanup), in modes for pasted text, files and embedded use, with writing-sample voice matching. It
  never adds facts; it may shorten, merge or split passages.
- **Paraphraser** (`skills/paraphraser/SKILL.md`) — text paraphrasing. It reworks general sentences: new wording,
  new structure, less repetition, same meaning and source information.
- **Anti-AI Writer** (`skills/anti-ai-writer/SKILL.md` + `blacklisted-words.md`) — the Anti-AI-Slop Writing Directive:
  structural rules against detectable AI writing patterns (no rule of three, no uniform sentence length, no
  parataxis, no hedging seesaw, no passive voice, punctuation limits, banned words and openers), with accuracy and
  honesty constraints and a self-check before every output. It is aimed at Indonesian academic prose.

## Integration into the agent organisation

The three skills are **not** merged into one prompt. Each is integrated into the agent that owns it:

- **Humanizer Agent** — owns `skills/humanizer/SKILL.md`. Applied when a draft, result or final document is ready for
  language cleanup.
- **Paraphraser Agent** — owns `skills/paraphraser/SKILL.md`. Applied when a rewrite of general sentences is needed
  while keeping the meaning and source information.
- **Anti-AI Writer / Academic Writer Agent** — owns `skills/anti-ai-writer/SKILL.md` (+ the banned-words list) as its
  writing directive. Used for the writing stages and for Indonesian academic prose.

The three may also be called sequentially or through a combined workflow, but each call runs the owning skill's own
instructions.

## Mandatory Humanizer constraint (project rule)

The project adds a mandatory Humanizer constraint on top of the skill: **the Humanizer may only fix general sentences.
It must not change academic terms, terminology or substance**. It must not:

- replace academic terms with synonyms (`Model SECI`, `Knowledge Management`, theory names, method names, concept
  names, research variables);
- change theory, method, concept or person names, research titles, reference titles, author names, years or DOIs;
- change citations or quotations, data, facts, arguments or conclusions;
- force a change when the original is already good, or when unsure.

If unsure, keep the original form.

## Terminology

Registered terms (Terminology Manager) must be preserved by the Humanizer, Paraphraser, Editor and Writer. The same
"if unsure, keep the original" rule applies.

## Workflow integration

- **Create from scratch**: writer runs with the Anti-AI Writer directive, the Humanizer cleans the general sentences
  afterwards, the Paraphraser may re-rewrite general sentences, the Editor checks language, the Citation Specialist
  checks references, the Formatter formats.
- **Create from materials**: source material is the primary source; no unverifiable additions; the Humanizer keeps the
  terms it was told to keep.
- **Document improvement**: original document stays available; revisions are saved as new versions; the Humanizer and
  Paraphraser fix general sentences only, terminology is preserved, the Formatter follows the uploaded template.

## Rules for adaptation

- The uploaded skill files are used as-is; this documentation describes the integration, not a rewrite of the skills.
- The three skills are not merged into one general prompt.
- No skill content was invented here.
- The mandatory Humanizer rule from the project brief (general sentences only, terminology preservation, keep original
  when unsure) is applied on top of the skill.
