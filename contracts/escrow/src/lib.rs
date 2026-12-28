#![no_std]
//! Orbit Courier escrow: a sender locks a token reward for a delivery
//! quest. The courier releases it by submitting the proof-of-delivery
//! preimage (the finished game run data) whose SHA-256 matches the
//! commitment stored at quest creation. After the deadline with no valid
//! proof, the sender can refund.

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, token, Address, Bytes, BytesN, Env,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    QuestNotFound = 1,
    QuestClosed = 2,
    ProofMismatch = 3,
    DeadlinePassed = 4,
    DeadlineNotReached = 5,
    InvalidReward = 6,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Status {
    Open,
    Released,
    Refunded,
}

#[contracttype]
#[derive(Clone, Debug)]
pub struct Quest {
    pub sender: Address,
    pub token: Address,
    pub reward: i128,
    pub proof_hash: BytesN<32>,
    pub deadline: u64,
    pub status: Status,
}

#[contracttype]
enum DataKey {
    NextId,
    Quest(u64),
}

#[contract]
pub struct EscrowContract;

#[contractimpl]
impl EscrowContract {
    /// Lock `reward` of `token` from `sender` for a new quest.
    /// `proof_hash` is SHA-256 of the expected proof preimage.
    /// Returns the quest id.
    pub fn create_quest(
        env: Env,
        sender: Address,
        token: Address,
        reward: i128,
        proof_hash: BytesN<32>,
        deadline: u64,
    ) -> Result<u64, Error> {
        sender.require_auth();
        if reward <= 0 {
            return Err(Error::InvalidReward);
        }
        if deadline <= env.ledger().timestamp() {
            return Err(Error::DeadlinePassed);
        }
        token::Client::new(&env, &token).transfer(
            &sender,
            &env.current_contract_address(),
            &reward,
        );
        let id: u64 = env.storage().instance().get(&DataKey::NextId).unwrap_or(0);
        env.storage().instance().set(&DataKey::NextId, &(id + 1));
        env.storage().persistent().set(
            &DataKey::Quest(id),
            &Quest {
                sender,
                token,
                reward,
                proof_hash,
                deadline,
                status: Status::Open,
            },
        );
        Ok(id)
    }

    /// Courier submits the proof preimage; if its SHA-256 matches the
    /// commitment and the deadline has not passed, the reward is released
    /// to the courier.
    pub fn submit_proof(
        env: Env,
        courier: Address,
        quest_id: u64,
        proof: Bytes,
    ) -> Result<(), Error> {
        courier.require_auth();
        let mut quest = Self::load(&env, quest_id)?;
        if quest.status != Status::Open {
            return Err(Error::QuestClosed);
        }
        if env.ledger().timestamp() > quest.deadline {
            return Err(Error::DeadlinePassed);
        }
        let hash = env.crypto().sha256(&proof);
        if hash.to_bytes() != quest.proof_hash {
            return Err(Error::ProofMismatch);
        }
        quest.status = Status::Released;
        env.storage()
            .persistent()
            .set(&DataKey::Quest(quest_id), &quest);
        token::Client::new(&env, &quest.token).transfer(
            &env.current_contract_address(),
            &courier,
            &quest.reward,
        );
        Ok(())
    }

    /// After the deadline with no valid proof, the sender reclaims the lock.
    pub fn refund(env: Env, quest_id: u64) -> Result<(), Error> {
        let mut quest = Self::load(&env, quest_id)?;
        quest.sender.require_auth();
        if quest.status != Status::Open {
            return Err(Error::QuestClosed);
        }
        if env.ledger().timestamp() <= quest.deadline {
            return Err(Error::DeadlineNotReached);
        }
        quest.status = Status::Refunded;
        env.storage()
            .persistent()
            .set(&DataKey::Quest(quest_id), &quest);
        token::Client::new(&env, &quest.token).transfer(
            &env.current_contract_address(),
            &quest.sender,
            &quest.reward,
        );
        Ok(())
    }

    pub fn get_quest(env: Env, quest_id: u64) -> Result<Quest, Error> {
        Self::load(&env, quest_id)
    }

    fn load(env: &Env, quest_id: u64) -> Result<Quest, Error> {
        env.storage()
            .persistent()
            .get(&DataKey::Quest(quest_id))
            .ok_or(Error::QuestNotFound)
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::{Address as _, Ledger};
    use soroban_sdk::{token::StellarAssetClient, Bytes};

    #[test]
    fn lock_proof_release_and_refund() {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(1_000);

        let sender = Address::generate(&env);
        let courier = Address::generate(&env);
        let token_admin = Address::generate(&env);
        let token_id = env.register_stellar_asset_contract_v2(token_admin.clone());
        let token = token_id.address();
        StellarAssetClient::new(&env, &token).mint(&sender, &1_000);

        let contract_id = env.register(EscrowContract, ());
        let client = EscrowContractClient::new(&env, &contract_id);

        // Quest 0: correct proof releases to courier.
        let proof = Bytes::from_slice(&env, b"route:A>B|time:35s|score:867|stars:6|hits:1");
        let proof_hash = env.crypto().sha256(&proof).to_bytes();
        let id = client.create_quest(&sender, &token, &250, &proof_hash, &2_000);
        assert_eq!(token::Client::new(&env, &token).balance(&sender), 750);

        let bad = Bytes::from_slice(&env, b"fake run");
        assert_eq!(
            client.try_submit_proof(&courier, &id, &bad),
            Err(Ok(Error::ProofMismatch))
        );
        client.submit_proof(&courier, &id, &proof);
        assert_eq!(token::Client::new(&env, &token).balance(&courier), 250);
        assert_eq!(client.get_quest(&id).status, Status::Released);

        // Quest 1: no proof before deadline, sender refunds after.
        let id2 = client.create_quest(&sender, &token, &100, &proof_hash, &1_500);
        assert_eq!(
            client.try_refund(&id2),
            Err(Ok(Error::DeadlineNotReached))
        );
        env.ledger().set_timestamp(1_501);
        client.refund(&id2);
        assert_eq!(token::Client::new(&env, &token).balance(&sender), 750);
        assert_eq!(client.get_quest(&id2).status, Status::Refunded);
    }
}
