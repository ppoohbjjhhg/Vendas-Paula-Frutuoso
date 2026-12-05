import { getFirebaseAI } from './firebase.js';

const NOTE_SCHEMA = {
  type: 'object',
  properties: {
    clientMentioned: { type: 'boolean' },
    clientName: { type: 'string' },
    age: { type: 'integer' },
    phone: { type: 'string' },
    address: { type: 'string' },
    district: { type: 'string' },
    city: { type: 'string' },
    debtMentioned: { type: 'boolean' },
    debtAmount: { type: 'number' },
    debtDueDateISO: { type: 'string' },
    debtDueDateText: { type: 'string' },
    notes: { type: 'string' },
    transcription: { type: 'string' },
  },
  required: [
    'clientMentioned', 'clientName', 'age', 'phone', 'address', 'district', 'city',
    'debtMentioned', 'debtAmount', 'debtDueDateISO', 'debtDueDateText', 'notes', 'transcription',
  ],
};

export async function transcribeHandwrittenNote(imageFile) {
  if (!imageFile?.type?.startsWith('image/')) {
    throw new Error('A foto da anotação não é uma imagem válida.');
  }
  const image = await prepareImage(imageFile);
  const ai = await getFirebaseAI();
  const { getGenerativeModel } = await import('firebase/ai');
  const model = getGenerativeModel(ai, {
    model: 'gemini-2.5-flash',
    systemInstruction: [
      'Você lê anotações manuscritas em português brasileiro para um sistema de vendas.',
      'Extraia somente o que estiver escrito e nunca invente, complete ou deduza informações.',
      'Retorne texto vazio para campos ausentes, idade 0 quando ilegível/ausente e valor 0 quando não houver valor legível.',
      'A data ISO só deve ser preenchida se dia, mês e ano estiverem explicitamente anotados.',
      'Se o texto mencionar dia e mês sem ano, deixe debtDueDateISO vazio e copie a data literal em debtDueDateText.',
      'Se houver dúvida de leitura, deixe o campo vazio e indique a incerteza em notes.',
      'Não faça cadastro nem tome decisões. Apenas transcreva os dados.',
    ].join(' '),
    generationConfig: {
      responseMimeType: 'application/json',
      responseJsonSchema: NOTE_SCHEMA,
      maxOutputTokens: 900,
    },
  });

  try {
    const result = await model.generateContent([
      { text: 'Leia a imagem e extraia os dados escritos seguindo o schema. Inclua dados de cliente e dívida somente se estiverem anotados.' },
      { inlineData: { mimeType: image.type, data: await fileToBase64(image) } },
    ]);
    const text = result.response.text();
    const data = JSON.parse(text);
    return validateTranscription(data);
  } catch (error) {
    throw new Error(explainAIError(error));
  }
}

function validateTranscription(data) {
  if (!data || typeof data !== 'object') throw new Error('A IA retornou uma resposta inválida. Tente uma foto mais nítida.');
  const cleanText = (value) => typeof value === 'string' ? value.trim().slice(0, 1000) : '';
  return {
    clientMentioned: data.clientMentioned === true,
    clientName: cleanText(data.clientName),
    age: Number.isInteger(data.age) && data.age > 0 && data.age <= 120 ? data.age : '',
    phone: cleanText(data.phone),
    address: cleanText(data.address),
    district: cleanText(data.district),
    city: cleanText(data.city),
    debtMentioned: data.debtMentioned === true,
    debtAmount: Number.isFinite(Number(data.debtAmount)) && Number(data.debtAmount) > 0 ? Number(data.debtAmount) : '',
    debtDueDateISO: isISODate(data.debtDueDateISO) ? data.debtDueDateISO : '',
    debtDueDateText: cleanText(data.debtDueDateText),
    notes: cleanText(data.notes),
    transcription: cleanText(data.transcription),
  };
}

function isISODate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

async function prepareImage(file) {
  const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
  if (!(file instanceof Blob) || !allowedTypes.has(file.type) || file.size === 0 || file.size > 20 * 1024 * 1024) {
    throw new Error('Use uma imagem JPEG, PNG, WebP ou AVIF de até 20 MB.');
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('O conteúdo do arquivo não corresponde a uma imagem válida.');
  }
  try {
    if (bitmap.width < 1 || bitmap.height < 1 || bitmap.width > 12000 || bitmap.height > 12000
      || bitmap.width * bitmap.height > 40000000) {
      throw new Error('A resolução da imagem excede o limite seguro de processamento.');
    }
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Não foi possível preparar a imagem.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Não foi possível preparar a imagem.')), 'image/jpeg', 0.82);
    });
  } finally {
    bitmap.close();
  }
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error || new Error('Não foi possível ler a foto.'));
    reader.readAsDataURL(file);
  });
}

function explainAIError(error) {
  const message = String(error?.message || '');
  const code = String(error?.code || '');
  const details = `${code} ${message}`;
  const status = Number(error?.customData?.status || message.match(/\[(\d{3})(?:\s|])/i)?.[1]);
  if (/API_KEY_INVALID|API key not valid/i.test(details)) {
    return 'A chave de API Firebase configurada foi rejeitada. Em Configurações do projeto → Geral → Seus apps, copie o apiKey do app Web deste mesmo projeto para VITE_FIREBASE_API_KEY no .env.local. Não use uma chave Gemini, Supabase ou service_role. Confira também se as restrições da chave permitem Firebase AI Logic API (firebasevertexai.googleapis.com), salve e reinicie o Vite.';
  }
  if (/App Check token is invalid|invalid App Check token/i.test(details)) {
    return 'O token de depuração do App Check não foi reconhecido. No console do navegador, copie o token atual exibido como “AppCheck debug token” e cadastre-o sem aspas em Firebase Console → App Check → Apps → app Web deste projeto → Manage debug tokens. Confirme que está no projeto vendapaulafrutuoso, salve, aguarde alguns minutos e recarregue o site. Não compartilhe o token.';
  }
  if (/App Check|reCAPTCHA|must enforce|deactivated/i.test(details)) {
    return `O Firebase recusou a solicitação pelo App Check. Para desenvolvimento local, ative VITE_FIREBASE_APP_CHECK_DEBUG=true, registre no Firebase Console o token exibido no console do navegador e tente novamente. ${message}`;
  }
  if (/api-not-enabled|has not been used in project|Firebase AI Logic API.*(?:not enabled|disabled)/i.test(details)) {
    return `A API do Firebase AI Logic não está habilitada neste projeto. No Firebase Console, abra AI Logic e conclua a configuração da Gemini Developer API. ${message}`;
  }
  if (/quota|resource_exhausted/i.test(details) || status === 429) return 'O limite de uso da IA foi atingido. Aguarde e confira cotas e faturamento no Google Cloud.';
  if (/permission-denied|PERMISSION_DENIED/i.test(details) || status === 403) {
    return `O Firebase negou o acesso à IA. Confira se a chave Firebase e o appId pertencem ao mesmo projeto, se AI Logic está habilitado e se o App Check está aceitando o app. Código: ${code || '403'}. Detalhe: ${message}`;
  }
  if (status) return `O serviço de IA respondeu com erro HTTP ${status}. Detalhe: ${message}`;
  if (/network|failed to fetch|fetch failed|networkerror|load failed|offline|err_connection|err_name_not_resolved/i.test(`${code} ${message}`)) {
    return `Não foi possível conectar ao serviço de IA. Confira a internet e se o navegador ou alguma extensão está bloqueando a conexão. Detalhe: ${message || code || 'falha de rede'}`;
  }
  return `Não foi possível ler a anotação: ${code ? `${code}: ` : ''}${message || 'erro desconhecido'}`;
}
