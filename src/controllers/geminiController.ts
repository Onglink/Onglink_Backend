import {Request, Response} from 'express';
import {GoogleGenAI} from '@google/genai';

export const geminiController = async (req: Request, res: Response) => {
  try {
    const {mensagem, historico} = req.body;

    if (!mensagem) {
      return res.status(400).json({error: 'A mensagem é obrigatória.'});
    }

    const apiKey = process.env.GOOGLE_API_KEY;
    if (!apiKey) {
      return res
        .status(500)
        .json({error: 'GOOGLE_API_KEY não configurada no servidor.'});
    }

    const ai = new GoogleGenAI({apiKey});

    // Converte as últimas 6 mensagens para o formato nativo do Gemini ('user' e 'model')
    const historicoRecente = Array.isArray(historico)
      ? historico.slice(-6)
      : [];

    const contents: Array<{
      role: 'user' | 'model';
      parts: Array<{text: string}>;
    }> = historicoRecente
      .filter((msg: any) => msg?.content)
      .map((msg: any) => ({
        role: msg.role === 'usuario' ? 'user' : 'model',
        parts: [{text: String(msg.content)}],
      }));

    // Garante que o histórico não comece com a mensagem inicial de boas-vindas do bot
    while (contents.length > 0 && contents[0].role === 'model') {
      contents.shift();
    }

    // Adiciona a pergunta atual no final
    contents.push({
      role: 'user',
      parts: [{text: String(mensagem)}],
    });

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents,
      config: {
        systemInstruction: `Você é o Assistente Virtual Oficial da plataforma Onglink.
Sua missão é ajudar usuários e visitantes com dúvidas sobre a plataforma, ONGs e assistência social.
Seja educado, claro e muito objetivo: responda em no máximo 2 parágrafos curtos.
Se não souber algo, diga que está em treinamento.`,
        maxOutputTokens: 400,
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
        error:
          'A IA demorou muito para responder. Tente enviar a pergunta novamente.',
      });
    }

    if (error.message?.includes('429') || error.status === 429) {
      return res.status(429).json({
        error:
          'Limite diário de mensagens da IA atingido. Tente novamente mais tarde.',
        detalhe: error.message,
      });
    }

    return res.status(500).json({
      error: 'Erro ao processar com a IA.',
      detalhe: error.message,
    });
  }
};
