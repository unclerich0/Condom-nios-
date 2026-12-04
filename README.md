# Seu Restaurante · demonstração do agente no WhatsApp

Página que imita o chat do WhatsApp. Com o servidor a correr e a chave `GEMINI_API_KEY` definida, as respostas vêm do Gemini. Se a IA falhar ou a chave estiver em falta, entra o agente por regras, para a demonstração não parar.

```bash
npm start
```

O servidor usa a porta `PORT` (ou 3000) e serve a página mais o `POST /api/chat`. No telemóvel funciona em ecrã inteiro; no computador aparece um telefone. Sem o servidor, abra `index.html` à mesma: o agente por regras continua a responder.

O agente trata da ementa e dos preços, do horário, da entrega e das reservas (nome, dia, hora e número de pessoas). Os pedidos não se fecham no chat: o agente envia o link da ementa no site. Reclamações, alergénios e o que não percebe passam a um atendente humano.

Uma conversa nova: o ícone no canto superior direito.
