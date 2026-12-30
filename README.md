# my-first-ai-project

个人记账网站。你可以记录收入和支出，查看总收入、总支出和自动计算的余额。

## 本地运行

需要 Node.js 22.22.2 或更高的 22.x 版本，或者 Node.js 24.15 或更高的 24.x 版本。

1. 安装依赖：

   ```bash
   npm install
   ```

2. 启动开发服务器：

   ```bash
   npm run dev
   ```

3. 在浏览器中打开 http://localhost:3000。

本地开发使用内嵌的 PGlite 数据库，不需要安装 PostgreSQL。数据保存在项目根目录的 `.pglite/` 文件夹中，重启开发服务器后仍然保留。要清空本地数据，先停止开发服务器，再删除 `.pglite/`。

本地开发使用 `cursor/identity.dev.ts` 中定义的模拟用户，不需要登录。

如果环境中设置了 `DATABASE_URL`，应用会连接该数据库。要使用本地 PGlite，请先取消设置 `DATABASE_URL`。

## 运行测试

```bash
npm test
```

测试使用内存中的 PGlite 数据库，不会读写 `.pglite/`。

## 其他命令

- `npm run typecheck` 检查 TypeScript 类型。
- `npm run build` 构建生产版本。如果设置了 `DATABASE_URL`，构建完成后会执行 `migrations/` 中的数据库迁移。
- `npm start` 启动生产服务器。在本地且未设置 `DATABASE_URL` 时，生产服务器使用内存数据库，停止后数据会丢失。日常本地使用请运行 `npm run dev`。

## 发布

请将应用发布为私有应用。应用根据登录用户的身份分别保存账目，公开访问时无法确认身份。
