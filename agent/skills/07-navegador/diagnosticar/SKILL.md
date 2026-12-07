---
name: diagnosticar-pagina-mestre
description: Use para erros web, lentidão, falha de API ou auditoria dos painéis do Mestre do PC. Modo padrão: somente leitura.
---
Aplica conectar-navegador-mestre antes. Orçamento: snapshot com selector; listagens com pageSize; console com types=["error","warning"].

Básico
1. pageId confirmado → 2. take_snapshot (selector quando possível) → 3. list_console_messages →
4. list_network_requests (paginate) → 5. get_network_request só nas reqids relevantes →
6. take_screenshot em webp se evidência visual.

Desempenho
1. `navigate_page` para a URL ANTES de `performance_start_trace` (reload:true, autoStop:true).
2. `performance_analyze_insight` só nos insights ligados ao problema; `lighthouse_audit` p/ a11y/SEO/boas práticas (exclui performance).
3. Após correção autorizada: repita a medição e compare.

Emulação: emulate/resize_page só sob pedido; registre e desfaça.

Relatório (tabela): evidência · alvo · impacto · causa (fato|hipótese) · correção · validação.
Evidência insuficiente = declare como declarado, sem causa inventada.
