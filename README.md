# Seu Restaurante · demonstração do agente no WhatsApp

Página que imita o chat do WhatsApp. Com o servidor a correr e a chave `GEMINI_API_KEY` definida, as respostas vêm do Gemini. Se a IA falhar ou a chave estiver em falta, entra o agente por regras, para a demonstração não parar.

```bash
npm start
```

O servidor usa a porta `PORT` (ou 3000) e serve a página mais o `POST /api/chat`. No telemóvel funciona em ecrã inteiro; no computador aparece um telefone. Sem o servidor, abra `index.html` à mesma: o agente por regras continua a responder.

O agente conversa como numa conversa de WhatsApp (sem botões nem cartões): cumprimenta, pergunta o que o cliente deseja e, quando ele pede uma categoria sem dizer o prato ("2 hambúrgueres"), pergunta qual e oferece o cardápio, que envia como link (`orderUrl` em `restaurants/seu-restaurante.json`, com a secção da categoria). Trata ainda do horário, da entrega e das reservas (nome, dia, hora e número de pessoas). O agente toma o pedido completo no chat: pratos, molho (obrigatório nos pratos "à escolha"; nos que já trazem molho, só o menciona), nome, telefone, entrega ou levantamento e confirmação com o total em Kz. O pedido chega ao painel da equipa em `/painel.html`. Reclamações, alergénios e o que não percebe passam a um atendente humano.

Uma conversa nova: o ícone no canto superior direito.

## Pedidos e painel da equipa

- `POST /api/orders` cria um pedido (validado contra a ementa; os preços são sempre calculados no servidor).
- `GET /api/orders` e `PATCH /api/orders/:id` (estado: novo, em preparação, pronto, entregue, cancelado) exigem o cabeçalho `x-pin` igual a `DASHBOARD_PIN` (por defeito `1234`; defina o seu na variável de ambiente).
- `painel.html` pede o PIN, mostra os pedidos mais recentes primeiro e atualiza a cada 5 segundos.
- Os pedidos ficam em `orders.json` (ou só em memória se o disco falhar). No plano grátis do Render o disco é efémero: cada novo deploy ou reinício apaga-os. TODO: base de dados.
- Na ementa (`menu.js`), cada prato pode ter `sauce: "choose"` com `sauceOptions`, ou `sauce: "included"` com `sauceName`.
