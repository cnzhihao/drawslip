# Domain setup · secretsantaslip.com

WHOIS (2026-12-06): **available** (`No match for domain "SECRETSANTASLIP.COM"`).

## Buy (智昊操作，需付款)

1. 在任意注册商购买 `secretsantaslip.com`（Cloudflare Registrar / Porkbun / Namecheap 均可）。
2. DNS：
   - `A` → `185.199.108.153` / `185.199.109.153` / `185.199.110.153` / `185.199.111.153`
   - 或 `CNAME` `www` / apex（若注册商支持）→ `cnzhihao.github.io`
3. GitHub 仓库已含根目录 `CNAME` 文件（内容 `secretsantaslip.com`）。
4. 打开 https://github.com/cnzhihao/drawslip/settings/pages → Custom domain 填 `secretsantaslip.com` → 勾选 Enforce HTTPS。
5. Search Console 用「网址前缀」验证 `https://secretsantaslip.com/`，提交 `https://secretsantaslip.com/sitemap.xml`。

当前临时地址（子目录）：https://cnzhihao.github.io/drawslip/  
域名生效前 **不要** 对旧地址做 meta refresh（避免用户打不开）。域名 HTTPS 通了以后，再在 github.io 首页加跳转。
