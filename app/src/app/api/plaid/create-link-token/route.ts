import { z } from 'zod';
import { NextResponse } from 'next/server';
import {
    CountryCode,
    LinkTokenCreateResponse,
    Products,
} from 'plaid';
import { getPlaidClient } from '@/lib/plaid/config';
import { verifiedUser } from '@/lib/server/session';

function parseProducts(): Products[] {
    const fromEnv = process.env.PLAID_PRODUCTS;
    if (!fromEnv) {
        return [Products.Transactions];
    }

    return fromEnv
        .split(',')
        .map((product) => product.trim().toLowerCase())
        .filter(Boolean) as Products[];
}

export async function POST() {
    try {
        const user = await verifiedUser();
        if (!user) {
            return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
        }

        const plaidClient = await getPlaidClient()
        const plaidResponse: LinkTokenCreateResponse = await plaidClient
            .linkTokenCreate({
                client_name: 'MintSage',
                user: { client_user_id: user.id },
                language: 'en',
                country_codes: [CountryCode.Us],
                products: parseProducts(),
                transactions: { days_requested: 365 },
            })
            .then((res) => res.data);

        return NextResponse.json(z.object({ link_token: z.string().min(1) }).parse(plaidResponse));
    } catch {
        console.error('Failed to create Plaid link token');
        return NextResponse.json(
            { error: 'Failed to create Plaid link token' },
            { status: 500 },
        );
    }
}

