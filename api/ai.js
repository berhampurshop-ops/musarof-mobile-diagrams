// Vercel Serverless Function: POST /api/ai
// Set these Vercel Environment Variables (Production):
//   OPENAI_API_KEY       = OpenAI secret key (private)
//   FIREBASE_WEB_API_KEY = the apiKey value from the app's Firebase config
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const openaiKey = process.env.OPENAI_API_KEY;
  const firebaseWebApiKey = process.env.FIREBASE_WEB_API_KEY;
  if (!openaiKey || !firebaseWebApiKey) {
    return res.status(500).json({ error: 'Vercel environment setup is incomplete. Ask the administrator to check the two AI environment variables.' });
  }

  const authHeader = req.headers.authorization || '';
  const tokenMatch = authHeader.match(/^Bearer\\s+(.+)$/i);
  if (!tokenMatch) {
    return res.status(401).json({ error: 'প্রথমে Musarof Mobile অ্যাপে লগইন করুন।' });
  }

  try {
    const verifyResponse = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: tokenMatch[1] })
      }
    );
    if (!verifyResponse.ok) {
      return res.status(401).json({ error: 'লগইন সেশন শেষ হয়েছে। আবার লগইন করুন।' });
    }
    const verified = await verifyResponse.json();
    if (!Array.isArray(verified.users) || verified.users.length === 0) {
      return res.status(401).json({ error: 'Firebase user verification failed.' });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const userInput = typeof body.input === 'string' ? body.input.trim().slice(0, 12000) : '';
    const instructions = typeof body.prompt === 'string' ? body.prompt.slice(0, 18000) : '';
    const model = typeof body.model === 'string' && /^[a-zA-Z0-9._-]{2,80}$/.test(body.model)
      ? body.model
      : 'gpt-4.1-mini';

    if (!userInput) return res.status(400).json({ error: 'প্রশ্ন লিখুন।' });

    const aiResponse = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openaiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        instructions: instructions || 'You are a helpful assistant for Musarof Mobile. Answer clearly and accurately.',
        input: userInput,
        max_output_tokens: 1200
      })
    });

    const data = await aiResponse.json().catch(() => ({}));
    if (!aiResponse.ok) {
      const message = data.error && data.error.message ? data.error.message : 'OpenAI request failed.';
      return res.status(aiResponse.status === 429 ? 429 : 502).json({ error: message });
    }

    let answer = typeof data.output_text === 'string' ? data.output_text : '';
    if (!answer && Array.isArray(data.output)) {
      answer = data.output
        .flatMap(item => Array.isArray(item.content) ? item.content : [])
        .filter(part => part.type === 'output_text')
        .map(part => part.text || '')
        .join('\\n');
    }
    if (!answer.trim()) return res.status(502).json({ error: 'OpenAI থেকে খালি উত্তর এসেছে।' });

    return res.status(200).json({ answer: answer.trim() });
  } catch (error) {
    console.error('Musarof Mobile AI error:', error);
    return res.status(500).json({ error: 'AI সার্ভিসে সাময়িক সমস্যা হয়েছে। পরে আবার চেষ্টা করুন।' });
  }
};
