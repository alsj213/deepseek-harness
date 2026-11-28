/** Skill-command advertisement and `$name` mention translation over the ACP bridge. */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { PROTOCOL_VERSION, type AvailableCommand } from '@agentclientprotocol/sdk'
import type { SkillSummary } from '@deepseek-ai/dsh-skill'
import { makeBridgeHarness, textResponse, type BridgeHarness } from './harness.ts'
import { skillCommands, translateSkillMentions, userInvocableNames } from '../src/skills.ts'

function summary(name: string, description: string, userInvocable = true): SkillSummary {
  return {
    name,
    description,
    invocation: { modelInvocable: true, userInvocable },
    source: 'user-dsh',
    provider: 'filesystem',
  }
}

function advertisedCommands(harness: BridgeHarness, sessionId: string): AvailableCommand[] | undefined {
  for (let index = harness.sessionUpdates.length - 1; index >= 0; index -= 1) {
    const entry = harness.sessionUpdates[index]
    if (entry?.sessionId !== sessionId || entry.update.sessionUpdate !== 'available_commands_update') continue
    return entry.update.availableCommands
  }
  return undefined
}

describe('skill command catalog', () => {
  it('advertises only user-invocable skills, prefixed for acpRegistry clients', () => {
    expect(skillCommands([
      summary('pstack', 'Portable skill stack'),
      summary('hidden', 'Model only', false),
    ])).toEqual([{ name: '$pstack', description: 'Portable skill stack' }])
  })

  it('rewrites only known $mentions at word boundaries', () => {
    const names = userInvocableNames([summary('pstack', 'Portable skill stack')])
    expect(translateSkillMentions([
      { type: 'text', text: '$pstack plan the change' },
      { type: 'text', text: 'cost $pstack is fine, $other is not' },
      { type: 'text', text: 'x$pstack and $pstack-extra stay' },
    ], names)).toEqual([
      { type: 'text', text: '/pstack plan the change' },
      { type: 'text', text: 'cost /pstack is fine, $other is not' },
      { type: 'text', text: 'x$pstack and $pstack-extra stay' },
    ])
  })

  it('leaves non-text blocks untouched', () => {
    const names = userInvocableNames([summary('pstack', 'Portable skill stack')])
    const image = { type: 'image' as const, data: 'AQ==', mimeType: 'image/png' }
    expect(translateSkillMentions([image], names)).toEqual([image])
  })
})

describe('skills over the ACP bridge', () => {
  let harness: BridgeHarness | undefined

  afterEach(async () => {
    await harness?.dispose()
    harness = undefined
  })

  it('publishes the session skill catalog after session/new', async () => {
    harness = await makeBridgeHarness({
      skills: [summary('pstack', 'Portable skill stack'), summary('hidden', 'Model only', false)],
    })
    await harness.client.initialize({ protocolVersion: PROTOCOL_VERSION, clientCapabilities: {} })
    const created = await harness.client.newSession({ cwd: process.cwd(), mcpServers: [] })
    await vi.waitFor(() => { expect(advertisedCommands(harness!, created.sessionId)).toBeDefined() })
    expect(advertisedCommands(harness, created.sessionId)).toEqual([
      { name: '$pstack', description: 'Portable skill stack' },
    ])
  })

  it('translates a picked skill mention into the harness /name gesture', async () => {
    harness = await makeBridgeHarness({
      skills: [summary('pstack', 'Portable skill stack')],
      script: [textResponse('done')],
    })
    await harness.client.initialize({ protocolVersion: PROTOCOL_VERSION, clientCapabilities: {} })
    const created = await harness.client.newSession({ cwd: process.cwd(), mcpServers: [] })
    await harness.client.prompt({
      sessionId: created.sessionId,
      prompt: [{ type: 'text', text: '$pstack review this change' }],
    })
    expect(harness.adapter.requests[0]?.messages.at(-1)?.content).toEqual([
      { type: 'text', text: '/pstack review this change' },
    ])
  })
})
