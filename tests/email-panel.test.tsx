import assert from "node:assert/strict";
import test from "node:test";
import { Toasty, TooltipProvider } from "@cloudflare/kumo";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";
import EmailPanel from "../app/components/EmailPanel";
import { queryKeys } from "../app/queries/keys";
import type { Email } from "../app/types";
import { Folders } from "../shared/folders";

const owner = "owner@example.com";
const incoming = {
	id: "original", thread_id: "thread", folder_id: Folders.INBOX,
	sender: "friend@example.org", recipient: owner, subject: "Dinner?",
	date: "2027-01-01T10:18:00Z", read: true, starred: false,
	body: "<style>#outlook a{padding:0}</style><p>Friday?</p>",
};
const draft = {
	...incoming, id: "reply", folder_id: Folders.DRAFT, in_reply_to: incoming.id,
	sender: owner, recipient: incoming.sender, date: "2027-01-01T10:18:03Z",
	body: "<p>I&#39;m free!</p>",
};

// The first thread render must show the selection without waiting for an effect.
function renderPanel(selected: Email, thread?: Email[]) {
	const client = new QueryClient();
	client.setQueryData(queryKeys.emails.detail(owner, selected.id), selected);
	if (thread) client.setQueryData(queryKeys.emails.thread(owner, incoming.thread_id), thread);

	return renderToStaticMarkup(
		<QueryClientProvider client={client}>
			<MemoryRouter initialEntries={[`/${owner}/${selected.folder_id}`]}>
				<TooltipProvider>
					<Toasty>
						<Routes>
							<Route path="/:mailboxId/:folder" element={<EmailPanel emailId={selected.id} />} />
						</Routes>
					</Toasty>
				</TooltipProvider>
			</MemoryRouter>
		</QueryClientProvider>,
	);
}

test("the selected inbox message stays open when a newer draft joins the thread", () => {
	const single = renderPanel(incoming);
	assert.match(single, /To: owner@example\.com/);
	const thread = renderPanel(incoming, [incoming, draft]);
	assert.match(thread, /Draft reply/);
	assert.match(thread, /To: owner@example\.com/);
	assert.equal(thread.match(/<iframe /g)?.length, 1);
	assert.doesNotMatch(thread, /&amp;#39;/);
});

test("opening the draft itself expands it and shows a clean preview of the original", () => {
	const thread = renderPanel(draft, [incoming, draft]);
	assert.match(thread, /To: friend@example\.org/);
	assert.equal(thread.match(/<iframe /g)?.length, 1);
	assert.match(thread, /Friday\?/);
	assert.doesNotMatch(thread, /#outlook/);
});
