package expo.modules.notifications.notifications.model;

import android.content.Context;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Parcel;
import android.os.Parcelable;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.ObjectStreamException;
import java.io.Serializable;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import androidx.annotation.VisibleForTesting;
import expo.modules.notifications.notifications.enums.NotificationPriority;
import expo.modules.notifications.notifications.interfaces.INotificationContent;
import expo.modules.notifications.notifications.presentation.builders.ExpoNotificationBuilder;
import kotlin.coroutines.Continuation;

/**
 * A POJO representing a local notification content: title, message, body, etc. Instances
 * should be created using {@link NotificationContent.Builder}.
 *
 * Note that it implements {@link Serializable} interfaces to store the object in the SharedPreferences.
 * Refactoring this class may require a migration strategy for the data stored in SharedPreferences.
 */
public class NotificationContent implements Parcelable, Serializable, INotificationContent {
  // Legacy parcels have a sticky byte (0 or 1) in place of the version.
  private static final byte PARCEL_VERSION_WITH_IMAGE = 2;
  private static final byte PARCEL_VERSION_WITH_CONVERSATION = 3;

  private String mTitle;
  private String mText;
  private String mSubtitle;
  private Number mBadgeCount;
  private boolean mShouldPlayDefaultSound;
  private Uri mSound;
  private boolean mShouldUseDefaultVibrationPattern;
  private long[] mVibrationPattern;
  private JSONObject mBody;
  private NotificationPriority mPriority;
  private Number mColor;
  private boolean mAutoDismiss;
  private String mCategoryId;
  private boolean mSticky;
  private String mGroup;
  private Uri mImage;
  private NotificationConversation mConversation;

  protected NotificationContent() {
  }

  public static final Creator<NotificationContent> CREATOR = new Creator<NotificationContent>() {
    @Override
    public NotificationContent createFromParcel(Parcel in) {
      return new NotificationContent(in);
    }

    @Override
    public NotificationContent[] newArray(int size) {
      return new NotificationContent[size];
    }
  };

  @Nullable
  public String getTitle() {
    return mTitle;
  }

  @Nullable
  public String getText() {
    return mText;
  }

  @Nullable
  public String getSubText() {
    return mSubtitle;
  }

  @Nullable
  public Number getBadgeCount() {
    return mBadgeCount;
  }

  @Override
  public boolean getShouldPlayDefaultSound() {
    return mShouldPlayDefaultSound;
  }

  @Override
  public boolean getShouldUseDefaultVibrationPattern() {
    return mShouldUseDefaultVibrationPattern;
  }

  @Nullable
  public String getSoundName() {
    return mSound != null ? mSound.getLastPathSegment() : null;
  }

  @Nullable
  @Override
  public Object getImage(@NonNull Context context, @NonNull Continuation<? super Bitmap> $completion) {
    if (mImage != null) {
      Bitmap image = ExpoNotificationBuilder.largeIconFromUri(context, mImage);
      if (image != null) {
        return image;
      }
    }
    if (mConversation != null) {
      // The large icon shows as the conversation's picture, so the app-wide one doesn't belong there.
      return null;
    }
    return ExpoNotificationBuilder.largeIconFromManifest(context);
  }

  @Override
  public boolean containsImage() {
    return true;
  }

  @Nullable
  public long[] getVibrationPattern() {
    return mVibrationPattern;
  }

  @Nullable
  public JSONObject getBody() {
    return mBody;
  }

  @Nullable
  public NotificationPriority getPriority() {
    return mPriority;
  }

  @Nullable
  public Number getColor() {
    return mColor;
  }

  public boolean isAutoDismiss() {
    return mAutoDismiss;
  }

  public String getCategoryId() {
    return mCategoryId;
  }
  
  @Nullable
  public String getGroup() {
    return mGroup;
  }

  public boolean isSticky() {
    return mSticky;
  }

  @Nullable
  public Uri getImageUri() {
    return mImage;
  }

  @Nullable
  public NotificationConversation getConversation() {
    return mConversation;
  }

  @Override
  public int describeContents() {
    return 0;
  }

  protected NotificationContent(Parcel in) {
    mTitle = in.readString();
    mText = in.readString();
    mSubtitle = in.readString();
    mBadgeCount = (Number) in.readSerializable();
    mShouldPlayDefaultSound = in.readByte() != 0;
    mSound = in.readParcelable(getClass().getClassLoader());
    mShouldUseDefaultVibrationPattern = in.readByte() != 0;
    mVibrationPattern = in.createLongArray();
    try {
      mBody = new JSONObject(in.readString());
    } catch (JSONException | NullPointerException e) {
      // do nothing
    }
    Number priorityNumber = (Number) in.readSerializable();
    if (priorityNumber != null) {
      mPriority = NotificationPriority.fromNativeValue(priorityNumber.intValue());
    }
    mColor = (Number) in.readSerializable();
    mAutoDismiss = in.readByte() == 1;
    mCategoryId = in.readString();
    byte versionOrSticky = in.readByte();
    int version = versionOrSticky >= PARCEL_VERSION_WITH_IMAGE ? versionOrSticky : 1;
    mSticky = (version >= PARCEL_VERSION_WITH_IMAGE ? in.readByte() : versionOrSticky) == 1;
    mGroup = in.readString();
    if (version >= PARCEL_VERSION_WITH_IMAGE) {
      mImage = in.readParcelable(getClass().getClassLoader());
    }
    if (version >= PARCEL_VERSION_WITH_CONVERSATION) {
      mConversation = in.readParcelable(NotificationConversation.class.getClassLoader());
    }
  }

  @Override
  public void writeToParcel(Parcel dest, int flags) {
    dest.writeString(mTitle);
    dest.writeString(mText);
    dest.writeString(mSubtitle);
    dest.writeSerializable(mBadgeCount);
    dest.writeByte((byte) (mShouldPlayDefaultSound ? 1 : 0));
    dest.writeParcelable(mSound, 0);
    dest.writeByte((byte) (mShouldUseDefaultVibrationPattern ? 1 : 0));
    dest.writeLongArray(mVibrationPattern);
    dest.writeString(mBody != null ? mBody.toString() : null);
    dest.writeSerializable(mPriority != null ? mPriority.getNativeValue() : null);
    dest.writeSerializable(mColor);
    dest.writeByte((byte) (mAutoDismiss ? 1 : 0));
    dest.writeString(mCategoryId);
    dest.writeByte(PARCEL_VERSION_WITH_CONVERSATION);
    dest.writeByte((byte) (mSticky ? 1 : 0));
    dest.writeString(mGroup);
    dest.writeParcelable(mImage, 0);
    dest.writeParcelable(mConversation, 0);
  }

  //                                           EXPONOTIFCONTENT02
  private static final long serialVersionUID = 397666843266836802L;

  private void writeObject(java.io.ObjectOutputStream out) throws IOException {
    out.writeObject(mTitle);
    out.writeObject(mText);
    out.writeObject(mSubtitle);
    out.writeObject(mBadgeCount);
    out.writeByte(mShouldPlayDefaultSound ? 1 : 0);
    out.writeObject(mSound == null ? null : mSound.toString());
    out.writeByte(mShouldUseDefaultVibrationPattern ? 1 : 0);
    if (mVibrationPattern == null) {
      out.writeInt(-1);
    } else {
      out.writeInt(mVibrationPattern.length);
      for (long duration : mVibrationPattern) {
        out.writeLong(duration);
      }
    }
    out.writeObject(mBody != null ? mBody.toString() : null);
    out.writeObject(mPriority != null ? mPriority.getNativeValue() : null);
    out.writeObject(mColor);
    out.writeByte(mAutoDismiss ? 1 : 0);
    out.writeObject(mCategoryId != null ? mCategoryId.toString() : null);
    out.writeByte(mSticky ? 1 : 0);
    out.writeObject(mGroup);
    out.writeObject(mImage == null ? null : mImage.toString());
    out.writeObject(mConversation);
  }

  private void readObject(java.io.ObjectInputStream in) throws IOException, ClassNotFoundException {
    mTitle = (String) in.readObject();
    mText = (String) in.readObject();
    mSubtitle = (String) in.readObject();
    mBadgeCount = (Number) in.readObject();
    mShouldPlayDefaultSound = in.readByte() == 1;
    String soundUri = (String) in.readObject();
    if (soundUri == null) {
      mSound = null;
    } else {
      mSound = Uri.parse(soundUri);
    }
    mShouldUseDefaultVibrationPattern = in.readByte() == 1;
    int vibrationPatternLength = in.readInt();
    if (vibrationPatternLength < 0) {
      mVibrationPattern = null;
    } else {
      mVibrationPattern = new long[vibrationPatternLength];
      for (int i = 0; i < vibrationPatternLength; i++) {
        mVibrationPattern[i] = in.readLong();
      }
    }
    String bodyString = (String) in.readObject();
    if (bodyString == null) {
      mBody = null;
    } else {
      try {
        mBody = new JSONObject(bodyString);
      } catch (JSONException | NullPointerException e) {
        // do nothing
      }
    }
    Number priorityNumber = (Number) in.readObject();
    if (priorityNumber != null) {
      mPriority = NotificationPriority.fromNativeValue(priorityNumber.intValue());
    }
    mColor = (Number) in.readObject();
    mAutoDismiss = in.readByte() == 1;
    String categoryIdString = (String) in.readObject();
    if (categoryIdString == null) {
      mCategoryId = null;
    } else {
      mCategoryId = new String(categoryIdString);
    }
    mSticky = in.readByte() == 1;
    try {
      mGroup = (String) in.readObject();
    } catch (java.io.OptionalDataException | java.io.EOFException e) {
      // Backward compatibility: old serialized data won't have this field
    }
    try {
      String imageUri = (String) in.readObject();
      mImage = imageUri == null ? null : Uri.parse(imageUri);
    } catch (java.io.OptionalDataException | java.io.EOFException e) {
      // Backward compatibility: old serialized data won't have this field
    }
    try {
      mConversation = (NotificationConversation) in.readObject();
    } catch (java.io.OptionalDataException | java.io.EOFException e) {
      // Backward compatibility: old serialized data won't have this field
    }
  }

  private void readObjectNoData() throws ObjectStreamException {
  }

  public static class Builder {
    private final NotificationContent content;

    public Builder() {
      content = new NotificationContent();
      useDefaultSound();
      useDefaultVibrationPattern();
    }

    public Builder setTitle(String title) {
      content.mTitle = title;
      return this;
    }

    public Builder setSubtitle(String subtitle) {
      content.mSubtitle = subtitle;
      return this;
    }

    public Builder setText(String text) {
      content.mText = text;
      return this;
    }

    public Builder setBody(JSONObject body) {
      content.mBody = body;
      return this;
    }

    public Builder setPriority(NotificationPriority priority) {
      content.mPriority = priority;
      return this;
    }

    public Builder setBadgeCount(Number badgeCount) {
      content.mBadgeCount = badgeCount;
      return this;
    }

    public Builder useDefaultVibrationPattern() {
      content.mShouldUseDefaultVibrationPattern = true;
      content.mVibrationPattern = null;
      return this;
    }

    @VisibleForTesting(otherwise = VisibleForTesting.NONE)
    Builder disableVibrations() {
      // remote notifications can come without vibrations
      // we use this method do emulate that in tests
      content.mShouldUseDefaultVibrationPattern = false;
      content.mVibrationPattern = null;
      return this;
    }

    public Builder setVibrationPattern(long[] vibrationPattern) {
      content.mShouldUseDefaultVibrationPattern = false;
      content.mVibrationPattern = vibrationPattern;
      return this;
    }

    public Builder useDefaultSound() {
      content.mShouldPlayDefaultSound = true;
      content.mSound = null;
      return this;
    }

    public Builder setSound(Uri sound) {
      content.mShouldPlayDefaultSound = false;
      content.mSound = sound;
      return this;
    }

    public Builder setColor(Number color) {
      content.mColor = color;
      return this;
    }

    public Builder setAutoDismiss(boolean autoDismiss) {
      content.mAutoDismiss = autoDismiss;
      return this;
    }

    public Builder setCategoryId(String categoryId) {
      content.mCategoryId = categoryId;
      return this;
    }
    
    public Builder setSticky(boolean sticky) {
      content.mSticky = sticky;
      return this;
    }

    public Builder setGroup(String group) {
      // An empty group would be nameless. iOS also reports it as null.
      content.mGroup = group == null || group.isEmpty() ? null : group;
      return this;
    }

    public Builder setImage(Uri image) {
      content.mImage = image;
      return this;
    }

    public Builder setConversation(NotificationConversation conversation) {
      content.mConversation = conversation;
      return this;
    }

    public NotificationContent build() {
      return content;
    }
  }
}
