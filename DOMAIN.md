# Domain setup · secretsantaslip.online

智昊决定：用 **Spaceship** 买 **`.online`**。

- WHOIS（2026-12-06）：可注册
- Spaceship 标价：首年促销约 **$0.98**，续费约 **$15.08**（以结账页为准）
- 搜索页截图：航海目录 `作业/截图/spaceship-secretsantaslip-online.png`

## 购买后（顺序）

1. Spaceship 结账完成 `secretsantaslip.online`。
2. DNS 指到 GitHub Pages（A：`185.199.108.153` / `185.199.109.153` / `185.199.110.153` / `185.199.111.153`，或按 Spaceship/GitHub 文档）。
3. 仓库根目录加入 `CNAME`，内容一行：`secretsantaslip.online`  
   （**买好之前不要加**，否则 github.io 会 301 到空域。）
4. GitHub → Settings → Pages → Custom domain → Enforce HTTPS。
5. 把各页 `canonical` / OG / `sitemap.xml` / `robots.txt` 改成 `https://secretsantaslip.online/`。
6. GSC 验证新域并提交 sitemap。

临时站：https://cnzhihao.github.io/drawslip/
