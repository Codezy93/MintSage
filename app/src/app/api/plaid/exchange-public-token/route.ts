import { z } from 'zod';
import { NextResponse } from 'next/server';
import { getPlaidClient } from '@/lib/plaid/config';
import { savePlaidToken } from '@/lib/plaid/tokens';
import { verifiedUser } from '@/lib/server/session';

export async function POST(request: Request) {
    try {
        const user = await verifiedUser();
        if (!user) {
            return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
        }

        const parsed = z.object({ public_token: z.string().trim().min(1), remember: z.literal(true).default(true) }).safeParse(await request.json().catch(() => null));
        if (!parsed.success) {
            return NextResponse.json(
                { error: 'Missing public_token when exchanging token' },
                { status: 400 },
            );
        }

        const plaidClient = await getPlaidClient()
        const exchangeResponse = await plaidClient
            .itemPublicTokenExchange({ public_token: parsed.data.public_token })
            .then((res) => res.data);

        const exchanged = z.object({ access_token: z.string().min(1),item_id:z.string().min(1) }).parse(exchangeResponse);
        await savePlaidToken(user, exchanged.access_token, exchanged.item_id, parsed.data.remember);
        return NextResponse.json({ connected: true });
    } catch {
        console.error('Failed to complete Plaid token exchange or storage');
        return NextResponse.json(
            { error: 'Failed to exchange Plaid public token' },
            { status: 500 },
        );
    }
}
