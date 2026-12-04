import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { verifiedUser } from '@/lib/local/session'
import { bankState, plaidKeysReady, preferences } from '@/lib/local/setup'
import { accountList, ledgerStats, linkedBank } from '@/lib/local/bank'
import { PageBody, PageHero } from '@/components/app/page-hero'
import { AiServiceForm } from '@/components/settings/ai-service-form'
import { Card, CardTitle } from '@/components/ui/card'
import { BankSettings, RemoveAccess } from './settings-panels'

export const metadata: Metadata = { title: 'Settings' }

export default async function Settings() {
  const owner = await verifiedUser()
  if (!owner) redirect('/login')
  const [prefs, keys, bank, stats] = await Promise.all([
    preferences(owner.id),
    plaidKeysReady(),
    bankState(owner.id),
    ledgerStats(owner.id),
  ])
  const summary = bank.connected ? await linkedBank(owner.id) : null

  return (
    <div className="flex min-h-screen flex-col">
      <PageHero
        current="settings"
        owner={owner.id}
        width="narrow"
        title="Settings"
        lead="Your bank and AI connections."
      />
      <PageBody width="narrow" className="-mt-12 gap-5">
        <BankSettings
          keys={keys}
          linked={bank.linked}
          connected={bank.connected}
          institution={summary?.institution ?? null}
          accounts={accountList(summary)}
          periodic={prefs.periodic_sync}
          lastSync={prefs.last_sync}
          count={stats.count}
        />
        <Card aria-labelledby="ai-h" className="flex flex-col gap-5 p-7">
          <div>
            <CardTitle id="ai-h">AI service</CardTitle>
            <p className="mt-2 mb-0 text-base text-slate">Answers questions and runs checks.</p>
          </div>
          <AiServiceForm mode="settings" initialProvider={prefs.provider} initialModel={prefs.model} />
          <details className="disclosure border-t border-hairline pt-1.5">
            <summary>What does an online AI service see?</summary>
            <ul className="m-0 pl-5 text-sm leading-7 text-slate">
              <li>Your question, with card, account and other identifiers removed.</li>
              <li>Spending summaries and your transactions: dates, merchant names, categories and amounts (recent activity and anything your question names).</li>
              <li>For alerts: dated amounts and the type of pattern found.</li>
              <li>Never transaction or account IDs, bank tokens or keys.</li>
              <li>Ollama runs inside your Docker stack, so nothing leaves your computer.</li>
            </ul>
          </details>
        </Card>
        <RemoveAccess linked={bank.linked} institution={summary?.institution ?? null} accounts={accountList(summary)} count={stats.count} />
      </PageBody>
    </div>
  )
}
