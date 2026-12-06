# Domain setup · secretsantaslip.com

WHOIS (2026-12-06): **available**.

> 注意：仓库**暂时不放**根目录 `CNAME`。过早写入会导致 `cnzhihao.github.io/drawslip/` 301 到尚未解析的自定义域，站点会暂时打不开。

## 购买后按这个顺序做

1. 注册商购买 `secretsantaslip.com`。
2. DNS 指到 GitHub Pages（A 记录 185.199.108.153 等，或按 GitHub 文档）。
3. 再把 `CNAME` 文件加回仓库，内容一行：`secretsantaslip.com`
4. Repo → Settings → Pages → Custom domain → Enforce HTTPS。
5. 把各页 `canonical` / OG / `sitemap.xml` / `robots.txt` 里的域名从 `cnzhihao.github.io/drawslip` 改成 `https://secretsantaslip.com/`。
6. GSC 验证新域并提交 sitemap。

临时可访问：https://cnzhihao.github.io/drawslip/
