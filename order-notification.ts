import { Resend } from 'resend';

// This pulls your secret key from Vercel's settings
const resend = new Resend(process.env.RESEND_API_KEY);

export default async function handler(req, res) {
  // We only care about POST requests from Supabase
  if (req.method === 'POST') {
    const { record } = req.body;

    try {
      await resend.emails.send({
        from: 'onboarding@resend.dev',
        to: 'YOUR_RESEND_EMAIL@gmail.com', // ⚠️ CHANGE THIS to your Resend login email
        subject: '📦 New Pokezard Order!',
        html: `
          <h1>New Order Received!</h1>
          <p><strong>Order ID:</strong> ${record.id}</p>
          <p>Check your Supabase dashboard for more details.</p>
        `,
      });
      return res.status(200).json({ success: true });
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  } else {
    // If you visit this link in a browser, you will see this:
    return res.status(200).send('Pokezard API is active and waiting for orders!');
  }
}