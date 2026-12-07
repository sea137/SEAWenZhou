/** Stable IDs are stored in books. Keep legacy kinds; labels and new kinds live in one registry. */
export const relationshipKinds = {
  ally: { name: '同盟 / 友谊', color: '#5da58a' },
  conflict: { name: '对立 / 冲突', color: '#ce797c' },
  family: { name: '亲缘 / 师承', color: '#ad94cf' },
  romance: { name: '爱情 / 情感', color: '#c28c9d' },
  mentor: { name: '师徒 / 传承', color: '#b89a68' },
  work: { name: '同僚 / 从属', color: '#6d9fc1' },
  care: { name: '照料 / 守护', color: '#68aaa6' },
  debt: { name: '恩情 / 亏欠', color: '#b7987c' },
  rival: { name: '竞争 / 较量', color: '#c38b59' },
  trade: { name: '交易 / 利益', color: '#9fa56d' },
  secret: { name: '秘密 / 隐瞒', color: '#a28ab7' },
  other: { name: '其他关系', color: '#8396af' },
} as const
export type RelationshipKind = keyof typeof relationshipKinds
export function isRelationshipKind(value: unknown): value is RelationshipKind { return typeof value === 'string' && Object.hasOwn(relationshipKinds, value) }
