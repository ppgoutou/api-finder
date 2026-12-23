/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useTranslation } from 'react-i18next'

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { TitledCard } from '@/components/ui/titled-card'

/** Short answers to what people ask before they buy or use a card. */
export function VideoCardGuide(props: { validDays: number }) {
  const { t } = useTranslation()
  const answers = [
    {
      question: t('How many cards does a video take?'),
      answer: t(
        'The number shown under each model for the resolution you pick. The length of the video does not change it.'
      ),
    },
    {
      question: t('What happens when a video fails?'),
      answer: t(
        'Its cards come back by themselves and keep the date they were valid until.'
      ),
    },
    {
      question: t('How long do cards last?'),
      answer: t(
        'Purchased cards last {{days}} days. Gifted cards have their own date, shown under your cards. The cards that expire first are used first.',
        { days: props.validDays }
      ),
    },
    {
      question: t('Can I use cards through the API?'),
      answer: t(
        'Yes. Call the model with your API key as usual and the cards are taken from your account. Cards marked as site only cannot be used this way.'
      ),
    },
    {
      question: t('Can cards be turned into balance?'),
      answer: t(
        'No. Cards pay for videos only, and wallet balance cannot buy cards.'
      ),
    },
    {
      question: t('Can I get a refund for cards?'),
      answer: t(
        'No. Cards cannot be refunded once bought, used or not. A duplicate charge, or a refund the law requires, is still paid back: contact support.'
      ),
    },
  ]
  return (
    <TitledCard
      title={t('How video cards work')}
      disableHoverEffect
      contentClassName='px-3 py-1 sm:px-5'
    >
      <Accordion>
        {answers.map((entry) => (
          <AccordionItem key={entry.question} value={entry.question}>
            <AccordionTrigger>{entry.question}</AccordionTrigger>
            <AccordionContent className='text-muted-foreground'>
              {entry.answer}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </TitledCard>
  )
}
