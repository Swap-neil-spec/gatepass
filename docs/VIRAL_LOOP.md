# The next approval

29 October 2026. This is a local loop. It does not send mail, and it does not count people.

Someone approves a high-risk call on the desk. They prove presence in this browser, and the desk issues a Decision Record. The confirmation then says **Request an approval from someone**.

That button builds a link on this origin, `http://localhost:4174/#ask=...` when the desk is on localhost. The next person opens it on this computer. They see a new challenge. They still have to prove presence and press Approve. The signed arguments are the case and the template `pending_at_clearing`. The sentence they typed is only the card summary. It is not hashed into the record, so a sentence cannot sneak an advice phrase into the signature.

The link does not leave the machine. `127.0.0.1` can open the challenge, and it still cannot finish presence, because an IP address is not a relying party. This is not a passkey product and not HAPS.

There is no analytics event and no invite count.
