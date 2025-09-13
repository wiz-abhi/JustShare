import { MongoClient } from 'mongodb';
import { NextResponse } from 'next/server';

let cachedClient = null;
let cachedDb = null;

async function connectToDatabase() {
  if (cachedClient && cachedDb) {
    return { client: cachedClient, db: cachedDb };
  }

  try {
    const client = new MongoClient(process.env.MONGO_URL);
    await client.connect();
    const db = client.db('cryptlink');
    
    cachedClient = client;
    cachedDb = db;
    
    return { client, db };
  } catch (error) {
    console.error('Database connection error:', error);
    throw error;
  }
}

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function POST(request, { params }) {
  try {
    const { path } = params;
    const endpoint = path ? path.join('/') : '';
    const body = await request.json();
    const { db } = await connectToDatabase();

    switch (endpoint) {
      case 'shares':
        return await createShare(db, body);
      case 'items':
        return await createItem(db, body);
      default:
        return NextResponse.json({ error: 'Endpoint not found' }, { status: 404, headers: corsHeaders });
    }
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500, headers: corsHeaders });
  }
}

export async function GET(request, { params }) {
  try {
    const { path } = params;
    const endpoint = path ? path.join('/') : '';
    const { searchParams } = new URL(request.url);
    const { db } = await connectToDatabase();

    switch (endpoint) {
      case 'shares':
        const shareId = searchParams.get('id');
        return await getShare(db, shareId);
      case 'items':
        const linkId = searchParams.get('linkId');
        return await getItems(db, linkId);
      default:
        return NextResponse.json({ error: 'Endpoint not found' }, { status: 404, headers: corsHeaders });
    }
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500, headers: corsHeaders });
  }
}

export async function PUT(request, { params }) {
  try {
    const { path } = params;
    const endpoint = path ? path.join('/') : '';
    const body = await request.json();
    const { db } = await connectToDatabase();

    switch (endpoint) {
      case 'items':
        return await updateItem(db, body);
      default:
        return NextResponse.json({ error: 'Endpoint not found' }, { status: 404, headers: corsHeaders });
    }
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500, headers: corsHeaders });
  }
}

export async function DELETE(request, { params }) {
  try {
    const { path } = params;
    const endpoint = path ? path.join('/') : '';
    const { searchParams } = new URL(request.url);
    const { db } = await connectToDatabase();

    switch (endpoint) {
      case 'items':
        const itemId = searchParams.get('id');
        return await deleteItem(db, itemId);
      default:
        return NextResponse.json({ error: 'Endpoint not found' }, { status: 404, headers: corsHeaders });
    }
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500, headers: corsHeaders });
  }
}

// Database operations
async function createShare(db, data) {
  const { linkId, salt, hasPassword, expiresAt, customSlug } = data;
  
  // Ensure salt is properly formatted as array
  const saltArray = Array.isArray(salt) ? salt : (salt ? Array.from(salt) : []);
  
  const shareData = {
    linkId,
    salt: saltArray,
    hasPassword,
    expiresAt: new Date(expiresAt),
    customSlug,
    createdAt: new Date(),
    itemCount: 0
  };

  // Check if custom slug exists
  if (customSlug) {
    const existing = await db.collection('shares').findOne({ customSlug });
    if (existing) {
      return NextResponse.json({ error: 'Custom link already exists' }, { status: 400, headers: corsHeaders });
    }
  }

  await db.collection('shares').insertOne(shareData);
  
  return NextResponse.json({ 
    success: true, 
    linkId,
    shareUrl: customSlug ? `/s/${customSlug}` : `/s/${linkId}`
  }, { headers: corsHeaders });
}

async function getShare(db, shareId) {
  let share;
  
  // Try to find by linkId first, then by customSlug
  share = await db.collection('shares').findOne({ linkId: shareId });
  if (!share) {
    share = await db.collection('shares').findOne({ customSlug: shareId });
  }
  
  if (!share) {
    return NextResponse.json({ error: 'Share not found' }, { status: 404, headers: corsHeaders });
  }

  // Check if expired
  if (share.expiresAt && new Date() > share.expiresAt) {
    return NextResponse.json({ error: 'Share has expired' }, { status: 410, headers: corsHeaders });
  }

  return NextResponse.json({ 
    linkId: share.linkId,
    salt: share.salt,
    hasPassword: share.hasPassword,
    expiresAt: share.expiresAt,
    itemCount: share.itemCount
  }, { headers: corsHeaders });
}

async function createItem(db, data) {
  const { linkId, itemId, encryptedData, iv, type, filename, size } = data;
  
  // Ensure IV is properly formatted as array
  const ivArray = Array.isArray(iv) ? iv : (iv ? Array.from(iv) : []);
  
  const itemData = {
    itemId,
    linkId,
    encryptedData,
    iv: ivArray,
    type,
    filename,
    size,
    createdAt: new Date(),
    updatedAt: new Date()
  };

  await db.collection('items').insertOne(itemData);
  
  // Update item count in share
  await db.collection('shares').updateOne(
    { linkId },
    { $inc: { itemCount: 1 } }
  );

  return NextResponse.json({ success: true, itemId }, { headers: corsHeaders });
}

async function getItems(db, linkId) {
  const items = await db.collection('items').find({ linkId }).toArray();
  
  const responseItems = items.map(item => ({
    itemId: item.itemId,
    encryptedData: item.encryptedData,
    iv: item.iv,
    type: item.type,
    filename: item.filename,
    size: item.size,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt
  }));

  return NextResponse.json({ items: responseItems }, { headers: corsHeaders });
}

async function updateItem(db, data) {
  const { itemId, encryptedData, iv } = data;
  
  // Ensure IV is properly formatted as array
  const ivArray = Array.isArray(iv) ? iv : (iv ? Array.from(iv) : []);
  
  await db.collection('items').updateOne(
    { itemId },
    { 
      $set: { 
        encryptedData,
        iv: ivArray,
        updatedAt: new Date()
      }
    }
  );

  return NextResponse.json({ success: true }, { headers: corsHeaders });
}

async function deleteItem(db, itemId) {
  const result = await db.collection('items').deleteOne({ itemId });
  
  if (result.deletedCount === 0) {
    return NextResponse.json({ error: 'Item not found' }, { status: 404, headers: corsHeaders });
  }

  return NextResponse.json({ success: true }, { headers: corsHeaders });
}

// Cleanup expired shares (run periodically)
export async function cleanupExpired(db) {
  const now = new Date();
  
  // Find expired shares
  const expiredShares = await db.collection('shares').find({
    expiresAt: { $lt: now }
  }).toArray();

  // Delete items for expired shares
  for (const share of expiredShares) {
    await db.collection('items').deleteMany({ linkId: share.linkId });
  }

  // Delete expired shares
  await db.collection('shares').deleteMany({ expiresAt: { $lt: now } });
}