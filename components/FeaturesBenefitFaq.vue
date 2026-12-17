<script setup lang="ts">
import { computed } from 'vue'
import { getLangValue } from '~/utils/global.utils'

const props = defineProps<{ benefits: { id: string; question: string; answer: string }[] | null }>()
const benefits = computed(() => props.benefits || [])
const { locale } = useI18n()

// Add Plus Jakarta Sans font
useHead({
  link: [
    {
      rel: 'preconnect',
      href: 'https://fonts.googleapis.com'
    },
    {
      rel: 'preconnect',
      href: 'https://fonts.gstatic.com',
      crossorigin: ''
    },
    {
      rel: 'stylesheet',
      href: 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@200;300;400;500;600;700;800&display=swap'
    }
  ]
});
</script>

<template>
  <div v-if="benefits.length" class="w-full px-4 py-12" style="font-family: 'Plus Jakarta Sans', sans-serif;">
    <div class="container max-w-3xl mx-auto py-12">
      <h2 class="text-2xl font-bold text-center mb-6" style="font-family: 'Plus Jakarta Sans', sans-serif;">{{ $t('app.faq.title') }}</h2>

      <Accordion type="single" collapsible class="w-full">
        <AccordionItem
          v-for="benefit in benefits"
          :key="benefit.id"
          :value="benefit.id"
        >
          <AccordionTrigger class="hover:bg-muted px-4 rounded-md text-left" style="font-family: 'Plus Jakarta Sans', sans-serif;">
            {{ getLangValue(benefit.question, locale) }}
          </AccordionTrigger>
          <AccordionContent>
            <p class="text-muted-foreground px-6 py-4 pb-2 border-x border-border" style="font-family: 'Plus Jakarta Sans', sans-serif;">{{ getLangValue(benefit.answer, locale) }}</p>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  </div>
</template>
