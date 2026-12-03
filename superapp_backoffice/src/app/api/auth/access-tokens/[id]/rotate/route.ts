import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';

const BACKEND_URL =
  process.env.BACKEND_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:3000';

async function resolveToken(request: Request): Promise<string | null> {
  const clientAuth = request.headers.get('authorization');
  if (clientAuth && clientAuth.startsWith('Bearer ')) {
    return clientAuth.substring(7);
  }
  const cookieStore = await cookies();
  return cookieStore.get('auth_token')?.value ?? null;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const token = await resolveToken(request);

    const res = await fetch(`${BACKEND_URL}/auth/access-tokens/${id}/rotate`, {
      method: 'POST',
      headers: {
        Authorization: token ? `Bearer ${token}` : '',
        'Content-Type': 'application/json',
      },
    });

    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Failed to rotate token' },
      { status: 500 },
    );
  }
}
