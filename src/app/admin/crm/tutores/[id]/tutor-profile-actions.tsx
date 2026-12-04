'use client'

import { Button } from "@/components/ui/button"
import { MessageCircle } from "lucide-react"
import { GuardianDialog } from '../components/guardian-dialog'
import { TournamentAccessButton } from '@/components/admin/tournament-access-button'
import { GuardianAccessButton } from '@/components/admin/guardian-access-button'

interface Props {
    guardian: any
}

export function TutorProfileActions({ guardian }: Props) {
    const formatWhatsAppNumber = (phone: string) => {
        const cleaned = phone.replace(/\D/g, '')
        // If it's a 9-digit number (typical Spanish mobile), prepend 34
        if (cleaned.length === 9) {
            return `34${cleaned}`
        }
        return cleaned
    }

    return (
        <div className="flex gap-2 flex-wrap justify-end">
            <TournamentAccessButton guardianId={guardian.id} email={guardian.email} />
            <GuardianAccessButton id={guardian.id} hasAccount={Boolean(guardian.user_id)} email={guardian.email} />

            {guardian.phone && (
                <Button variant="outline" className="text-green-600 border-green-200 bg-green-50 hover:bg-green-100" asChild>
                    <a href={`https://wa.me/${formatWhatsAppNumber(guardian.phone)}`} target="_blank" rel="noopener noreferrer">
                        <MessageCircle className="mr-2 h-4 w-4" /> WhatsApp
                    </a>
                </Button>
            )}

            <GuardianDialog mode="edit" guardian={guardian} />
        </div>
    )
}
