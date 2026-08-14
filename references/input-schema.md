# 输入数据格式

使用 UTF-8 JSON。推荐结构：

```json
{
  "posts": [
    {
      "title": "内容标题",
      "url": "可选的视频链接",
      "publishedAt": 0,
      "displayedComments": 0,
      "comments": [
        {
          "id": "评论 ID",
          "user": "公开昵称",
          "content": "评论原文",
          "likes": 0,
          "parentId": "",
          "hasImage": false,
          "createdAt": 0
        }
      ]
    }
  ]
}
```

字段约定：

- `title`、`comments[].content` 为必需字段。
- `parentId` 非空且不为 `0` 时视为子评论并排除。
- `displayedComments` 用于披露覆盖差异，未知时填 `0`。
- `publishedAt` 和 `createdAt` 可使用 Unix 时间戳或可排序的时间字符串。
- `user` 缺失时输出“未显示”，不得猜测。
- `url`、真实评论数据和审核输出都属于运行数据，不应提交到 Skill 仓库。

可选配置文件：

```json
{
  "competitorTerms": ["竞品名或别称"],
  "sensitiveTerms": ["项目特有敏感词"],
  "factTerms": ["需核实的产品术语"]
}
```

运行时通过 `--config <配置.json>` 传入。配置文件可能包含业务信息，不要提交到公开仓库。
