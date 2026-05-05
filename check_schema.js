import { createClient } from '@supabase/supabase-js';

const rawUrl = process.env.VITE_SUPABASE_URL || '';
const supabaseUrl = rawUrl.replace('/rest/v1/', '').replace('/rest/v1', '');
const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_API_KEY;

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function guessColumn() {
  const tryInsert = async (payload) => {
     const { error } = await supabase.from('orders').insert([payload]);
     if (error) {
        return "ERROR: " + error.message;
     }
     return "SUCCESS";
  };

  const payload = {
    id: "#PX-" + Math.floor(Math.random() * 900000),
    cart: [{ id: 1, quantity: 2}],
    customerName: 'Test',
    phone: '123123',
    address: 'test',
    district: 'Dhaka',
    total: 100,
    status: 'Placed',
    paymentMethod: 'COD',
    paymentAmountType: 'Full',
    courier: 'Pathao Courier',
    steps: [{name: 'Order Placed'}],
    created_at: new Date().toISOString(),
  };

  console.log("Insert result:", await tryInsert(payload));
}

guessColumn();
