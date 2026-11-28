import { Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';

export const geminiController = async (req: Request, res: Response) => {
  try {
    const { mensagem, historico } = req.body;

    if (!mensagem) {
      return res.status(400).json({ error: 'A mensagem é obrigatória.' });
    }

    const apiKey = process.env.GOOGLE_API_KEY;
    if (!apiKey) {
      return res
        .status(500)
        .json({ error: 'GOOGLE_API_KEY não configurada no servidor.' });
    }

    const ai = new GoogleGenAI({ apiKey });

    const historicoRecente = Array.isArray(historico)
      ? historico.slice(-6)
      : [];

    const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];

    for (const msg of historicoRecente) {
      const texto = String(msg?.content || msg?.text || msg?.mensagem || '').trim();
      if (!texto) continue;

      const role: 'user' | 'model' =
        msg.role === 'usuario' || msg.role === 'user' ? 'user' : 'model';

      // Garante alternância estrita: se vierem duas mensagens seguidas do mesmo papel, concatena
      if (contents.length > 0 && contents[contents.length - 1].role === role) {
        contents[contents.length - 1].parts[0].text += `\n${texto}`;
      } else {
        contents.push({ role, parts: [{ text: texto }] });
      }
    }

    // Remove saudação inicial do bot se ela for o primeiro item
    while (contents.length > 0 && contents[0].role === 'model') {
      contents.shift();
    }

    const perguntaAtual = String(mensagem).trim();

    // Evita duplicar a pergunta atual caso o frontend já a tenha colocado no final do histórico
    const ultimoItem = contents[contents.length - 1];
    if (ultimoItem && ultimoItem.role === 'user') {
      if (ultimoItem.parts[0].text !== perguntaAtual) {
        ultimoItem.parts[0].text += `\n${perguntaAtual}`;
      }
    } else {
      contents.push({
        role: 'user',
        parts: [{ text: perguntaAtual }],
      });
    }

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents,
      config: {
        systemInstruction: `Você é o Assistente Virtual Oficial da plataforma Onglink.
Sua missão é ajudar usuários e visitantes com dúvidas sobre a plataforma, ONGs e assistência social.
Seja educado, claro e direto: responda em no máximo 2 parágrafos curtos.
Se não souber algo, diga que está em treinamento.`,
        maxOutputTokens: 1024,
        abortSignal: AbortSignal.timeout(25000),
      },
    });

    return res.status(200).json({
      sucesso: true,
      resposta: response.text || 'Não consegui gerar uma resposta no momento.',
    });
  } catch (error: any) {
    console.error('DETALHE DO ERRO:', error);

    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      return res.status(504).json({
        error: 'A IA demorou muito para responder. Tente enviar a pergunta novamente.',
      });
    }

    if (error.message?.includes('429') || error.status === 429) {
      return res.status(429).json({
        error: 'Limite diário de mensagens da IA atingido. Tente novamente mais tarde.',
        detalhe: error.message,
      });
    }

    return res.status(500).json({
      error: 'Erro ao processar com a IA.',
      detalhe: error.message,
    });
  }
};