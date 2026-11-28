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
const SKILL_MENTION = /(^|\s)\/?\$([a-z0-9]+(?:-[a-z0-9]+)*)(?=\s|$)/gu

/**
 * Advertise one command per human-invocable skill.
 * @param skills - invocation-neutral catalog from the skill registry.
 * @returns ACP commands with the client prefix.
 */
export function skillCommands(skills: readonly SkillSummary[]): AvailableCommand[] {
  return skills
    .filter(skill => skill.invocation.userInvocable)
    .map(skill => ({ name: `${SKILL_COMMAND_PREFIX}${skill.name}`, description: skill.description }))
}

/**
 * Names the current catalog accepts as user invocations.
 * @param skills - invocation-neutral catalog from the skill registry.
 * @returns the user-invocable skill names.
 */
export function userInvocableNames(skills: readonly SkillSummary[]): ReadonlySet<string> {
  return new Set(skills.filter(skill => skill.invocation.userInvocable).map(skill => skill.name))
}

/**
 * Merge adjacent text blocks so a token split across blocks is classified once.
 * @param prompt - wire prompt blocks in order.
 * @returns the same blocks with adjacent text concatenated.
 */
function mergeAdjacentText(prompt: readonly ContentBlock[]): ContentBlock[] {
  const merged: ContentBlock[] = []
  for (const block of prompt) {
    const last = merged.at(-1)
    if (block.type === 'text' && last?.type === 'text') {
      merged[merged.length - 1] = { ...last, text: last.text + block.text }
    } else {
      merged.push(block)
    }
  }
  return merged
}

/**
 * Rewrite `$name` mentions naming a user-invocable skill into `/name`.
 * @param prompt - wire prompt blocks in order.
 * @param names - names the current catalog accepts as user invocations.
 * @returns the translated blocks.
 */
export function translateSkillMentions(
  prompt: readonly ContentBlock[],
  names: ReadonlySet<string>,
): ContentBlock[] {
  if (names.size === 0) return [...prompt]
  return mergeAdjacentText(prompt).map((block) => {
    if (block.type !== 'text') return block
    const text = block.text.replace(SKILL_MENTION, (match, lead: string, name: string) =>
      names.has(name) ? `${lead}/${name}` : match)
    return text === block.text ? block : { ...block, text }
  })
}
