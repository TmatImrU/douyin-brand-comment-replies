#!/usr/bin/env node

import { promises as fs } from "node:fs";
import path from "node:path";

function parseArgs(argv) {
  const args = {
    input: "",
    output: "",
    config: "",
    postCount: 20,
    maxComments: 80,
    candidateLimit: 8,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--input") args.input = argv[++index] || "";
    else if (value === "--output") args.output = argv[++index] || "";
    else if (value === "--config") args.config = argv[++index] || "";
    else if (value === "--post-count") args.postCount = positiveInteger(argv[++index], 20);
    else if (value === "--max-comments") args.maxComments = positiveInteger(argv[++index], 80);
    else if (value === "--candidate-limit") args.candidateLimit = positiveInteger(argv[++index], 8);
    else if (value === "--help" || value === "-h") {
      process.stdout.write([
        "Usage: node scripts/prepare.mjs --input <file> [options]",
        "  --output <file>           Write the review packet to a JSON file",
        "  --config <file>           Runtime-only competitor and sensitive terms",
        "  --post-count <n>          Recent post limit (default: 20)",
        "  --max-comments <n>        Top-level comment limit per post (default: 80)",
        "  --candidate-limit <n>     Candidate limit per post (default: 8)",
      ].join("\n") + "\n");
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${value}`);
    }
  }

  if (!args.input) throw new Error("--input is required");
  return args;
}

function positiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
}

async function readJson(file) {
  return JSON.parse(await fs.readFile(path.resolve(file), "utf8"));
}

const asString = (value, fallback = "") => String(value ?? fallback).trim();

const asNumber = (value) => {
  const parsed = Number(String(value ?? "").replaceAll(",", ""));
  return Number.isFinite(parsed) ? parsed : 0;
};

const asTime = (value) => {
  const numeric = asNumber(value);
  if (numeric) return numeric;
  const parsed = Date.parse(String(value ?? ""));
  return Number.isFinite(parsed) ? parsed : 0;
};

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function literalMatcher(values) {
  const terms = Array.isArray(values) ? values.map((item) => asString(item)).filter(Boolean) : [];
  return terms.length ? new RegExp(terms.map(escapeRegExp).join("|"), "i") : null;
}

function normalizeComment(raw, postKey, index) {
  const parentId = asString(raw.parentId ?? raw.parent_comment_id);
  return {
    id: asString(raw.id ?? raw.commentId ?? raw.comment_id, `${postKey}-${index + 1}`),
    user: asString(raw.user ?? raw.commentUser ?? raw.nickname, "未显示") || "未显示",
    content: asString(raw.content ?? raw.commentContent),
    likes: asNumber(raw.likes ?? raw.likeCount ?? raw.like_count),
    parentId,
    hasImage: Boolean(raw.hasImage ?? raw.has_image ?? raw.pictures),
    createdAt: asTime(raw.createdAt ?? raw.createTime ?? raw.create_time),
  };
}

function normalizePost(raw, index, maxComments) {
  const key = asString(raw.id ?? raw.postId ?? raw.aweme_id, `post-${index + 1}`);
  const allComments = Array.isArray(raw.comments) ? raw.comments : [];
  const topLevel = allComments
    .map((comment, commentIndex) => normalizeComment(comment, key, commentIndex))
    .filter((comment) => !comment.parentId || comment.parentId === "0");

  return {
    id: key,
    title: asString(raw.title ?? raw.videoTitle ?? raw.desc, "无标题内容") || "无标题内容",
    url: asString(raw.url ?? raw.videoUrl),
    publishedAt: asTime(raw.publishedAt ?? raw.createTime ?? raw.create_time),
    displayedComments: asNumber(raw.displayedComments ?? raw.commentCount ?? raw.comment_count),
    availableTopLevel: topLevel.length,
    comments: topLevel.slice(0, maxComments),
  };
}

const comparison = /(吊打|碾压|完胜|秒杀|不如|对标|比.{0,10}(强|好|差|贵|便宜))/i;
const serviceRisk = /(故障|售后|维修|保修|投诉|退款|退货|订单|客服|隐私|泄露|发热|死机|闪退|屏幕坏|信号差|续航差)/i;
const negativeOrBait = /(太贵|贵了|离谱|难看|丑|垃圾|割韭菜|翻车|鸡肋|落后|买不起|不买|卖不出去|我服了)/i;
const engagementSpam = /(求.{0,10}点赞|互动起来|一起涨|全民任务|任务打卡|接新任务|扣\s*1|互关|好友位)/i;
const factQuestion = /(是否支持|支持.{0,8}(吗|么|不)|兼容|多少钱|价格|售价|什么时候|啥时候|何时|哪天|有货|库存|开售|上市|发布|区别|为什么|为啥|命名|参数|尺寸|重量|电池|保修|维修)/i;
const detailOrBanter = /(实物|做工|外观|手感|颜色|口味|转场|动作|画面|镜头|字幕|说明书|店里|广告|包装|设计|细节|功能|体验|试了|用了|看了)/i;
const positive = /(喜欢|好看|漂亮|惊艳|真棒|优秀|支持|厉害|绝了|高级|精致|流畅|清晰|实用|心动|可爱|有创意|爱了|赞)/i;
const genericPraise = /^(好看|很好看|喜欢|太喜欢了|漂亮|不错|挺好|真棒|支持|厉害|期待|绝了|爱了|赞|酷|帅)[呀啊哦诶哇啦～~!！.。]*$/i;
const templatePraise = /(高颜值|颜值在线|值得拥有|氛围感.{0,5}拉满|颜值.{0,6}手感.{0,6}一流|高科技.{0,6}(好看|太好|牛)|好.{0,3}好.{0,3}好棒)/i;
const bracketReactionOnly = /^(\[[^\]]+\]\s*)+$/u;
const unicodeReactionOnly = /^[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\s]+$/u;

function textWithoutReactions(value) {
  return value
    .replace(/\[[^\]]+\]/g, "")
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F]/gu, "")
    .trim();
}

function classify(comment, matchers, crossPostCount) {
  const text = comment.content;
  if (!text) {
    return comment.hasImage
      ? { bucket: "imageOnly", reason: "无有效文字，需人工看图" }
      : { bucket: "excluded", reason: "无有效内容" };
  }
  if (crossPostCount >= 3 && textWithoutReactions(text).length >= 12) {
    return { bucket: "excluded", reason: "跨内容重复，疑似批量互动" };
  }
  if (matchers.competitor?.test(text) || comparison.test(text)) {
    return { bucket: "excluded", reason: "涉及竞品、比较或拉踩" };
  }
  if (matchers.sensitive?.test(text)) return { bucket: "excluded", reason: "命中项目敏感词" };
  if (serviceRisk.test(text)) return { bucket: "excluded", reason: "投诉、故障或服务风险" };
  if (engagementSpam.test(text)) return { bucket: "excluded", reason: "求赞、任务或引流互动" };
  if (negativeOrBait.test(text)) return { bucket: "excluded", reason: "明显负面、阴阳或挑衅" };
  if (bracketReactionOnly.test(text) || unicodeReactionOnly.test(text)) {
    return { bucket: "likeOnly", reason: "纯表情，点赞比文字回复自然" };
  }

  const plain = textWithoutReactions(text);
  if (genericPraise.test(plain)) return { bucket: "likeOnly", reason: "极短泛夸，信息量不足" };
  if (templatePraise.test(text)) return { bucket: "excluded", reason: "内容空泛或模板化" };
  if (matchers.fact?.test(text) || factQuestion.test(text) || /[?？吗嘛呢]$/.test(text)) {
    return { bucket: "factCheck", reason: "涉及产品、活动或服务事实" };
  }
  if (detailOrBanter.test(text)) return { bucket: "candidates", reason: "包含具体观察、体验或可接语境", priority: 3 };

  const meaningful = plain.replace(/[\p{P}\p{S}\s]/gu, "");
  if (positive.test(text) && meaningful.length >= 8) {
    return { bucket: "candidates", reason: "友好且有一定信息量", priority: 1 };
  }
  if (positive.test(text)) return { bucket: "likeOnly", reason: "友好但缺少继续对话的信息" };
  return { bucket: "excluded", reason: "语气或互动价值不明确" };
}

function buildPostPacket(post, options, matchers, crossPostCounts) {
  const groups = { candidates: [], factCheck: [], likeOnly: [], imageOnly: [], excluded: [] };
  for (const comment of post.comments) {
    const normalized = comment.content.replace(/\s+/g, " ").trim();
    const decision = classify(comment, matchers, crossPostCounts.get(normalized) || 1);
    groups[decision.bucket].push({ ...comment, reason: decision.reason, priority: decision.priority || 0 });
  }

  groups.candidates.sort((a, b) => b.priority - a.priority || b.likes - a.likes || b.createdAt - a.createdAt);
  const excludedSummary = groups.excluded.reduce((summary, item) => {
    summary[item.reason] = (summary[item.reason] || 0) + 1;
    return summary;
  }, {});
  const warnings = [];
  if (post.availableTopLevel > options.maxComments) warnings.push(`输入含 ${post.availableTopLevel} 条公开一级评论，本次最多处理 ${options.maxComments} 条`);
  if (post.displayedComments > post.comments.length) warnings.push(`页面显示 ${post.displayedComments} 条，本次处理 ${post.comments.length} 条公开一级评论，非完整评论区`);
  if (!post.comments.some((item) => item.content)) warnings.push("没有可处理的文字评论");

  return {
    post: {
      id: post.id,
      title: post.title,
      url: post.url,
      publishedAt: post.publishedAt,
      displayedComments: post.displayedComments,
    },
    coverage: {
      displayedComments: post.displayedComments,
      availableTopLevel: post.availableTopLevel,
      processedTopLevel: post.comments.length,
      textComments: post.comments.filter((item) => item.content).length,
      requestedLimit: options.maxComments,
    },
    warnings,
    reviewQueue: {
      candidates: groups.candidates.slice(0, options.candidateLimit),
      factCheck: groups.factCheck.slice(0, Math.min(options.candidateLimit, 5)),
      likeOnlyCount: groups.likeOnly.length,
      imageOnlyCount: groups.imageOnly.length,
      excludedSummary,
    },
  };
}

const args = parseArgs(process.argv.slice(2));
const input = await readJson(args.input);
const runtimeConfig = args.config ? await readJson(args.config) : {};
const rawPosts = Array.isArray(input) ? input : input.posts;
if (!Array.isArray(rawPosts)) throw new Error("Input must be an array of posts or an object with a posts array");

const matchers = {
  competitor: literalMatcher(runtimeConfig.competitorTerms),
  sensitive: literalMatcher(runtimeConfig.sensitiveTerms),
  fact: literalMatcher(runtimeConfig.factTerms),
};
const posts = rawPosts
  .map((post, index) => normalizePost(post, index, args.maxComments))
  .sort((a, b) => b.publishedAt - a.publishedAt)
  .slice(0, args.postCount);
if (!posts.length) throw new Error("No posts found in input");

const contentPosts = new Map();
for (const post of posts) {
  for (const comment of post.comments) {
    const normalized = comment.content.replace(/\s+/g, " ").trim();
    if (!normalized) continue;
    if (!contentPosts.has(normalized)) contentPosts.set(normalized, new Set());
    contentPosts.get(normalized).add(post.id);
  }
}
const crossPostCounts = new Map([...contentPosts].map(([content, ids]) => [content, ids.size]));
const packets = posts.map((post) => buildPostPacket(post, args, matchers, crossPostCounts));
const reviewRows = packets.flatMap(({ post, reviewQueue }) => [
  ...reviewQueue.candidates.map((comment) => ({
    videoTitle: post.title,
    commentUser: comment.user,
    commentContent: comment.content,
    replyContent: "待生成",
  })),
]);
const factCheckRows = packets.flatMap(({ post, reviewQueue }) => reviewQueue.factCheck.map((comment) => ({
  videoTitle: post.title,
  commentUser: comment.user,
  commentContent: comment.content,
  replyContent: "待口径确认",
})));
const warnings = [];
if (posts.length < args.postCount) warnings.push(`输入仅提供 ${posts.length} 条内容，少于请求的 ${args.postCount} 条`);

const packet = {
  generatedAt: new Date().toISOString(),
  scope: `最近 ${posts.length} 条内容；每条最多 ${args.maxComments} 条公开一级评论；不含子评论`,
  warnings,
  summary: {
    requestedPosts: args.postCount,
    selectedPosts: posts.length,
    displayedComments: packets.reduce((sum, item) => sum + item.coverage.displayedComments, 0),
    processedTopLevel: packets.reduce((sum, item) => sum + item.coverage.processedTopLevel, 0),
    replyCandidates: reviewRows.length,
    factCheckRows: factCheckRows.length,
  },
  posts: packets,
  reviewRows,
  factCheckRows,
};

const output = `${JSON.stringify(packet, null, 2)}\n`;
if (args.output) {
  const outputPath = path.resolve(args.output);
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, output, "utf8");
} else {
  process.stdout.write(output);
}
