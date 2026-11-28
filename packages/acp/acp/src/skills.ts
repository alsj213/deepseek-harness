/**
 * Bridge dsh's human-invocable skill catalog onto ACP's available-command
 * channel, and translate the `$name` mention clients send back into the
 * `/name` gesture the harness claims.
 *
 * `acpRegistry` clients read `$`-prefixed command names as skills; selecting
 * one inserts a `$name` token into the prompt. dsh's deterministic skill
 * gesture is `/name` at a whitespace boundary, so the bridge rewrites known
 * user-invocable mentions before admitting the prompt.
 *
 * @module @deepseek-ai/dsh-acp/skills
 */

import type { AvailableCommand, ContentBlock } from '@agentclientprotocol/sdk'
import type { SkillSummary } from '@deepseek-ai/dsh-skill'

/** Command-name prefix `acpRegistry` clients read as a skill entry. */
export const SKILL_COMMAND_PREFIX = '$'

/** Client skill mention at a prompt-word boundary. Mirrors the harness gesture. */
const SKILL_MENTION = /(^|\s)\$([a-z0-9]+(?:-[a-z0-9]+)*)(?=\s|$)/gu

/** Advertise one `$name` command per human-invocable skill. */
export function skillCommands(skills: readonly SkillSummary[]): AvailableCommand[] {
  return skills
    .filter(skill => skill.invocation.userInvocable)
    .map(skill => ({ name: `${SKILL_COMMAND_PREFIX}${skill.name}`, description: skill.description }))
}

/** Names the current catalog accepts as user invocations. */
export function userInvocableNames(skills: readonly SkillSummary[]): ReadonlySet<string> {
  return new Set(skills.filter(skill => skill.invocation.userInvocable).map(skill => skill.name))
}

/** Rewrite `$name` mentions naming a user-invocable skill into `/name`. */
export function translateSkillMentions(
  prompt: readonly ContentBlock[],
  names: ReadonlySet<string>,
): ContentBlock[] {
  if (names.size === 0) return [...prompt]
  return prompt.map((block) => {
    if (block.type !== 'text') return block
    const text = block.text.replace(SKILL_MENTION, (match, lead: string, name: string) =>
      names.has(name) ? `${lead}/${name}` : match)
    return text === block.text ? block : { ...block, text }
  })
}
