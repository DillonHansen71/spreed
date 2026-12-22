/*!
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { shallowMount } from '@vue/test-utils'
import { cloneDeep } from 'es-toolkit'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { nextTick } from 'vue'
import { createStore } from 'vuex'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import NewMessage from './NewMessage.vue'
import router from '../../__mocks__/router.js'
import { ATTENDEE, CONVERSATION, PARTICIPANT } from '../../constants.ts'
import storeConfig from '../../store/storeConfig.js'
import { useChatExtrasStore } from '../../stores/chatExtras.ts'
import { useTokenStore } from '../../stores/token.ts'

const TOKEN = 'XXTOKENXX'

describe('NewMessage.vue', () => {
	let store
	let conversation

	/**
	 * @param {number} attendeeId Unique attendee id
	 * @param {string} actorType Actor type of the participant
	 */
	function addParticipant(attendeeId, actorType = ATTENDEE.ACTOR_TYPE.USERS) {
		store.dispatch('addParticipant', {
			token: TOKEN,
			participant: {
				attendeeId,
				actorType,
				actorId: `actor-${attendeeId}`,
				displayName: `Participant ${attendeeId}`,
			},
		})
	}

	/**
	 * @param {object} [props] Additional props of the component
	 * @return {import('@vue/test-utils').VueWrapper}
	 */
	function mountNewMessage(props) {
		return shallowMount(NewMessage, {
			global: {
				plugins: [router, store],
			},
			props: {
				token: TOKEN,
				...props,
			},
		})
	}

	beforeEach(() => {
		setActivePinia(createPinia())

		const tokenStore = useTokenStore()
		tokenStore.updateToken(TOKEN)
		tokenStore.updateLastJoinedConversationToken(TOKEN)

		conversation = {
			token: TOKEN,
			type: CONVERSATION.TYPE.GROUP,
			readOnly: CONVERSATION.STATE.READ_WRITE,
			permissions: PARTICIPANT.PERMISSIONS.CHAT,
			mentionPermissions: CONVERSATION.MENTION_PERMISSIONS.EVERYONE,
			participantType: PARTICIPANT.TYPE.USER,
		}
		const testStoreConfig = cloneDeep(storeConfig)
		testStoreConfig.modules.conversationsStore.getters.conversation = () => () => conversation
		store = createStore(testStoreConfig)
	})

	test('uses the sidebar participant count for the mention-all warning threshold', async () => {
		for (let attendeeId = 1; attendeeId <= 16; attendeeId++) {
			addParticipant(attendeeId)
		}
		addParticipant(17, ATTENDEE.ACTOR_TYPE.GUESTS)
		addParticipant(18, ATTENDEE.ACTOR_TYPE.EMAILS)
		addParticipant(19, ATTENDEE.ACTOR_TYPE.FEDERATED_USERS)
		addParticipant(101, ATTENDEE.ACTOR_TYPE.GROUPS)
		addParticipant(102, ATTENDEE.ACTOR_TYPE.CIRCLES)
		addParticipant(103, ATTENDEE.ACTOR_TYPE.TEAMS)
		addParticipant(104, ATTENDEE.ACTOR_TYPE.BOTS)
		addParticipant(105, ATTENDEE.ACTOR_TYPE.BRIDGED)

		const wrapper = mountNewMessage()
		await wrapper.setData({ text: '@all hello' })

		expect(wrapper.vm.participantCount).toBe(19)
		expect(wrapper.vm.showMentionAllWarning).toBe(false)

		addParticipant(20)

		expect(wrapper.vm.participantCount).toBe(20)
		expect(wrapper.vm.showMentionAllWarning).toBe(true)
		expect(wrapper.vm.mentionAllWarningText).toBe('This will notify 20 participants.')
	})

	test('shows the mention-all warning when the participant count is unknown', async () => {
		const wrapper = mountNewMessage()
		await wrapper.setData({ text: '@all hello' })

		expect(wrapper.vm.showMentionAllWarning).toBe(true)
		expect(wrapper.vm.mentionAllWarningText).toBe('This will notify all participants.')
	})

	test('warns that messages expire', () => {
		conversation.messageExpiration = 604800

		const noteCard = mountNewMessage().findComponent(NcNoteCard)

		expect(noteCard.props('type')).toBe('warning')
		expect(noteCard.props('text')).toBe('Message expiration set: 1 week')
	})

	test.each([
		['expiration is off', { messageExpiration: 0 }],
		['conversation is read-only', { readOnly: CONVERSATION.STATE.READ_ONLY }],
		['participant can not post messages', { permissions: PARTICIPANT.PERMISSIONS.CUSTOM }],
		['message is broadcasted to breakout rooms', {}, { dialog: true, broadcast: true }],
	])('does not warn about expiration when %s', (_, attributes, props) => {
		Object.assign(conversation, { messageExpiration: 604800 }, attributes)

		expect(mountNewMessage(props).findComponent(NcNoteCard).exists()).toBe(false)
	})

	test('does not warn about expiration when a sent message is edited', async () => {
		conversation.messageExpiration = 604800
		const wrapper = mountNewMessage()

		useChatExtrasStore().setMessageIdToEdit(TOKEN, 1)
		await nextTick()

		expect(wrapper.findComponent(NcNoteCard).exists()).toBe(false)
	})

	test('warns that messages expire when a scheduled message is edited', async () => {
		conversation.messageExpiration = 604800
		const wrapper = mountNewMessage()

		const chatExtrasStore = useChatExtrasStore()
		vi.spyOn(chatExtrasStore, 'getScheduledMessage').mockReturnValue({ message: 'text', timestamp: 0 })
		chatExtrasStore.setShowScheduledMessages(true)
		await nextTick()
		chatExtrasStore.setMessageIdToEdit(TOKEN, '1')
		await nextTick()

		expect(wrapper.vm.messageToEdit).toBeDefined()
		expect(wrapper.findComponent(NcNoteCard).props('text')).toBe('Message expiration set: 1 week')
	})
})
