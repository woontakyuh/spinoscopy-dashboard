// 순수 함수들 (네트워크/IO 없음) — 단위 테스트 대상.

/** Notion Title용 첫 줄 요약 */
export function firstLine(text, max = 80) {
  const line = (text || "").split("\n").map((s) => s.trim()).find(Boolean) ?? ""
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

/**
 * Threads 컨테이너 본문 앞에 붙는 메타(계정명·상대시각·빈 줄)를 제거.
 * 예: "choi.openai\n14분\n실제 본문…" → "실제 본문…"
 */
export function cleanThreadText(text, account) {
  let lines = (text || "").split("\n").map((s) => s.trim())

  const isRelTime = (l) =>
    /^\d+\s*(초|분|시간|일|주|개월|년)$/.test(l) || /^\d+[smhdwy]$/i.test(l)

  // 앞쪽 메타(계정명·토픽칩 "AI Threads"·상대시각·Pinned·빈 줄) 제거
  const isLeadMeta = (l) => {
    if (!l) return true
    if (account && l === account) return true
    if (/^[A-Za-z][\w ]* Threads$/.test(l)) return true // "AI Threads", "Tech Threads" 토픽칩
    if (/^(Pinned|고정됨)$/i.test(l)) return true
    if (isRelTime(l)) return true
    return false
  }
  let i = 0
  while (i < lines.length && isLeadMeta(lines[i])) i++
  lines = lines.slice(i)

  // 본문 끝: "Translate"/"View N more"/"N개 더" 등 UI에서 자름
  const cut = lines.findIndex((l) =>
    /^(Translate|번역(하기)?|View\s+\d+\s+more|\d+\s*more|더\s*보기|\d+개\s*더|Show more)$/i.test(l)
  )
  if (cut >= 0) lines = lines.slice(0, cut)

  // 꼬리의 참여수(좋아요/답글/리포트 숫자·슬래시·빈 줄) 제거
  const isEngagement = (l) => l === "" || l === "/" || /^[\d.,]+[KkMm]?$/.test(l)
  while (lines.length && isEngagement(lines[lines.length - 1])) lines.pop()

  return lines.join("\n").trim()
}

/** YYYY-MM-DD 기준 N일 전 컷오프 문자열 */
export function sinceDate(days, nowMs) {
  return new Date(nowMs - days * 86400000).toISOString().slice(0, 10)
}

/** postedAt(YYYY-MM-DD)가 cutoff 이상이거나 비어있으면 통과 */
export function withinSince(item, cutoff) {
  return !item.postedAt || item.postedAt >= cutoff
}

/** 이미 저장된 PostId 집합을 제외하고 새 항목만 반환 */
export function dedupeByPostId(items, existingPostIds) {
  const seen = new Set(existingPostIds)
  const out = []
  for (const it of items) {
    if (!it || !it.postId || seen.has(it.postId)) continue
    seen.add(it.postId)
    out.push(it)
  }
  return out
}

/** 다양한 날짜 표현을 ISO(YYYY-MM-DD)로. 실패 시 "" */
export function normalizeDate(raw) {
  if (!raw) return ""
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return ""
  return d.toISOString().slice(0, 10)
}

/** "1.2K", "3.4M", "1.2만", "1,234", "" → 정수 */
export function parseCount(raw) {
  const t = String(raw ?? "").trim().replace(/,/g, "")
  if (!t) return 0
  const m = t.match(/^([\d.]+)\s*([KkMm천만]?)/)
  if (!m) return 0
  const n = Number(m[1])
  if (!Number.isFinite(n)) return 0
  const mul = { k: 1e3, K: 1e3, m: 1e6, M: 1e6, 천: 1e3, 만: 1e4 }[m[2]] ?? 1
  return Math.round(n * mul)
}

/** X 트윗 하단 role=group aria-label → 반응 수. 예: "277 replies, 119 reposts, 917 likes, 785 bookmarks, 98293 views" */
export function parseXGroup(label) {
  const out = { likes: 0, replies: 0, reposts: 0, views: 0 }
  for (const part of String(label || "").split(",")) {
    const m = part.trim().match(/^([\d.,]+[KkMm]?)\s+(\w+)/)
    if (!m) continue
    const n = parseCount(m[1])
    const k = m[2].toLowerCase()
    if (k.startsWith("like")) out.likes = n
    else if (k.startsWith("repl")) out.replies = n
    else if (k.startsWith("repost") || k.startsWith("retweet")) out.reposts = n
    else if (k.startsWith("view")) out.views = n
  }
  return out
}

/** 반응 점수(핫함): 좋아요 + 댓글×2 + 리포스트×3. 조회수는 X에만 있어 점수에서 뺀다 */
export function heatScore(e) {
  return (e?.likes ?? 0) + 2 * (e?.replies ?? 0) + 3 * (e?.reposts ?? 0)
}

/** 반응 수 → Notion number properties */
export function engagementProps(e) {
  return {
    Likes: { number: e?.likes ?? 0 },
    Replies: { number: e?.replies ?? 0 },
    Reposts: { number: e?.reposts ?? 0 },
    Views: { number: e?.views ?? null },
    EngagedAt: { date: { start: new Date().toISOString() } },
  }
}

/** 수집 항목 → Notion page properties */
export function toNotionProperties(item, collectedAtISO) {
  const props = {
    Title: { title: [{ text: { content: firstLine(item.text) || `(${item.platform})` } }] },
    Platform: { select: { name: item.platform } },
    Account: { rich_text: [{ text: { content: item.account } }] },
    PostId: { rich_text: [{ text: { content: item.postId } }] },
    URL: { url: item.url || null },
    FullText: { rich_text: [{ text: { content: (item.text || "").slice(0, 1900) } }] },
    CollectedAt: { date: { start: collectedAtISO } },
  }
  if (item.avatar) props.Avatar = { url: item.avatar }
  if (item.engagement) Object.assign(props, engagementProps(item.engagement))
  if (item.media?.length) props.Images = { rich_text: [{ text: { content: item.media.join("\n").slice(0, 1900) } }] }
  if (item.postedAt) props.PostedAt = { date: { start: item.postedAt } }
  return props
}
