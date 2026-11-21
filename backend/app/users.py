from fastapi import APIRouter, Cookie, Depends, HTTPException, Response, status
from app.auth import (
    get_current_user_profile,
    require_admin,
    revoke_session_cookie,
    set_session_cookie,
)
from app.db import (
    count_admins,
    create_user,
    delete_user,
    get_user_by_id,
    list_users,
    update_user,
    verify_user_credentials,
)
from app.models import (
    AdminCreateUserRequest,
    AdminUpdateUserRequest,
    AdminUserView,
    ChangePasswordRequest,
    DeleteAccountRequest,
    UpdateProfileRequest,
    UserProfile,
)

router = APIRouter(prefix="/api/users", tags=["users"])


@router.patch("/me", response_model=UserProfile)
def update_my_profile(
    payload: UpdateProfileRequest,
    profile: UserProfile = Depends(get_current_user_profile),
) -> UserProfile:
    return update_user(
        profile.id,
        display_name=payload.display_name,
        email=payload.email,
    )


@router.post("/me/password")
def change_my_password(
    payload: ChangePasswordRequest,
    response: Response,
    pm_session: str | None = Cookie(default=None),
    profile: UserProfile = Depends(get_current_user_profile),
) -> dict[str, str]:
    if not verify_user_credentials(profile.username, payload.current_password):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    update_user(profile.id, password=payload.new_password)
    revoke_session_cookie(response, pm_session)
    set_session_cookie(response, profile.username)
    return {"status": "password_updated"}


@router.delete("/me")
def delete_my_account(
    payload: DeleteAccountRequest,
    response: Response,
    pm_session: str | None = Cookie(default=None),
    profile: UserProfile = Depends(get_current_user_profile),
) -> dict[str, str]:
    if not verify_user_credentials(profile.username, payload.password):
        raise HTTPException(status_code=400, detail="Password is incorrect")
    if profile.role == "admin" and count_admins() <= 1:
        raise HTTPException(
            status_code=400,
            detail="Cannot delete the last admin account",
        )
    delete_user(profile.id)
    revoke_session_cookie(response, pm_session)
    return {"status": "deleted"}


@router.get("", response_model=list[AdminUserView])
def admin_list_users(
    _: UserProfile = Depends(require_admin),
) -> list[AdminUserView]:
    return list_users()


@router.post("", response_model=UserProfile, status_code=status.HTTP_201_CREATED)
def admin_create_user(
    payload: AdminCreateUserRequest,
    _: UserProfile = Depends(require_admin),
) -> UserProfile:
    try:
        return create_user(
            username=payload.username,
            password=payload.password,
            display_name=payload.display_name or payload.username,
            email=payload.email,
            role=payload.role,
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.patch("/{user_id}", response_model=UserProfile)
def admin_update_user(
    user_id: int,
    payload: AdminUpdateUserRequest,
    _: UserProfile = Depends(require_admin),
) -> UserProfile:
    target = get_user_by_id(user_id)
    if target is None:
        raise HTTPException(status_code=404, detail="User not found")
    if target.role == "admin" and payload.role == "member" and count_admins() <= 1:
        raise HTTPException(
            status_code=400,
            detail="Cannot demote the last admin account",
        )
    return update_user(
        user_id,
        display_name=payload.display_name,
        email=payload.email,
        role=payload.role,
        password=payload.password,
    )


@router.delete("/{user_id}")
def admin_delete_user(
    user_id: int,
    admin: UserProfile = Depends(require_admin),
) -> dict[str, str]:
    if admin.id == user_id:
        raise HTTPException(
            status_code=400,
            detail="Use account settings to delete your own account",
        )
    target = get_user_by_id(user_id)
    if target is None:
        raise HTTPException(status_code=404, detail="User not found")
    if target.role == "admin" and count_admins() <= 1:
        raise HTTPException(
            status_code=400,
            detail="Cannot delete the last admin account",
        )
    delete_user(user_id)
    return {"status": "deleted"}
