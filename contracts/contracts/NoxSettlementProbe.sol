// SPDX-License-Identifier: MIT
pragma solidity ^0.8.35;

import {
    Nox,
    externalEuint256,
    euint256
} from "@iexec-nox/nox-protocol-contracts/contracts/sdk/Nox.sol";

/// @title NoxSettlementProbe
/// @notice Minimal compile-time and local-test probe for GhostVault's
/// encrypted-input and asynchronous public-decryption boundary.
contract NoxSettlementProbe {
    euint256 private encryptedAggregate;

    event DecryptionRequested(bytes32 indexed handle);
    event DecryptionFinalized(bytes32 indexed handle, uint256 plaintextAmount);

    function setEncryptedAggregate(
        externalEuint256 externalHandle,
        bytes calldata inputProof
    ) external {
        encryptedAggregate = Nox.fromExternal(externalHandle, inputProof);
        Nox.allowThis(encryptedAggregate);
    }

    function requestPublicDecryption() external {
        require(Nox.isInitialized(encryptedAggregate), "Aggregate not initialized");

        Nox.allowPublicDecryption(encryptedAggregate);
        emit DecryptionRequested(euint256.unwrap(encryptedAggregate));
    }

    function finalizePublicDecryption(
        bytes calldata decryptionProof
    ) external view returns (uint256 plaintextAmount) {
        require(Nox.isInitialized(encryptedAggregate), "Aggregate not initialized");
        require(
            Nox.isPubliclyDecryptable(encryptedAggregate),
            "Decryption not requested"
        );

        plaintextAmount = Nox.publicDecrypt(encryptedAggregate, decryptionProof);
    }

    function aggregateHandle() external view returns (bytes32) {
        return euint256.unwrap(encryptedAggregate);
    }
}
