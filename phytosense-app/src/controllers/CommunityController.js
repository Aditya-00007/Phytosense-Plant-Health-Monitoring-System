import { useCallback, useEffect, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../context/AuthContext';
import { CROPS } from '../config/crops';
import {
  addPostComment,
  createPost,
  deletePost,
  getPostComments,
  getPosts,
  getFriends,
  getVisibleProfileFriends,
  getIncomingFriendRequests,
  getProfilePosts,
  getFriendStatus,
  searchPublicProfiles,
  getPublicProfile,
  respondToFriendRequest,
  sendFriendRequest,
  togglePostLike,
} from '../services/communityService';
import { getMainCrop } from '../utils/profile';
import { useAction } from '../utils/useAction';

export function useCommunityController() {
  const { user } = useAuth();
  const [posts, setPosts] = useState([]);
  const [text, setText] = useState('');
  const [media, setMedia] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [searchText, setSearchText] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [friends, setFriends] = useState([]);
  const [friendRequests, setFriendRequests] = useState([]);
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [selectedProfilePosts, setSelectedProfilePosts] = useState([]);
  const [selectedProfileFriends, setSelectedProfileFriends] = useState([]);
  const [selectedFriendState, setSelectedFriendState] = useState({ state: 'none' });
  const [peopleBusy, setPeopleBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoadError(null);
      const [loadedPosts, loadedFriends, loadedRequests] = await Promise.all([
        getPosts(user?.id), user?.id ? getFriends(user.id) : [], user?.id ? getIncomingFriendRequests(user.id) : [],
      ]);
      setPosts(loadedPosts);
      setFriends(loadedFriends);
      setFriendRequests(loadedRequests);
    } catch (e) {
      setLoadError(e.message);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const found = await searchPublicProfiles(searchText, user?.id);
        if (active) setSearchResults(found);
      } catch (error) {
        if (active) setLoadError(error.message);
      }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [searchText, user?.id]);

  const openPublicProfile = async (profileId) => {
    if (!profileId) return;
    setPeopleBusy(true);
    try {
      const [profile, relation, profilePosts] = await Promise.all([
        getPublicProfile(profileId), getFriendStatus(user.id, profileId), getProfilePosts(profileId, user.id),
      ]);
      setSelectedProfile(profile);
      setSelectedFriendState(relation);
      setSelectedProfilePosts(profilePosts);
      setSelectedProfileFriends(relation.state === 'friends' || profileId === user.id
        ? await getVisibleProfileFriends(profileId)
        : []);
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setPeopleBusy(false);
    }
  };

  const requestFriendship = async () => {
    if (!selectedProfile) return;
    try {
      await sendFriendRequest(user.id, selectedProfile.id);
      setSelectedFriendState({ state: 'sent' });
    } catch (error) { setLoadError(error.message); }
  };

  const handleFriendRequest = async (requestId, accept) => {
    try {
      await respondToFriendRequest(requestId, accept);
      await load();
      if (selectedProfile) setSelectedFriendState(await getFriendStatus(user.id, selectedProfile.id));
      if (selectedProfile && accept) setSelectedProfileFriends(await getVisibleProfileFriends(selectedProfile.id));
    } catch (error) { setLoadError(error.message); }
  };

  const postAction = useAction(async () => {
    if (!user?.id) throw new Error('Sign in to create a post');
    const post = await createPost({
      text: text.trim(),
      crop: getMainCrop(user) || CROPS[0],
      userId: user.id,
      media,
    });
    setPosts((prev) => [post, ...prev]);
    setText('');
    setMedia([]);
    return post;
  });

  const pickMedia = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setLoadError('Photo library permission is needed to attach media');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.All,
        allowsMultipleSelection: true,
        selectionLimit: 4,
        quality: 0.8,
        videoMaxDuration: 60,
      });
      if (!result.canceled) {
        setLoadError(null);
        setMedia(result.assets.slice(0, 4));
      }
    } catch (error) {
      setLoadError(error.message || 'Could not select that media file');
    }
  };

  const likePost = async (post) => {
    if (!user?.id) throw new Error('Sign in to like a post');
    setPosts((prev) => prev.map((item) => item.id === post.id
      ? { ...item, isLiked: !post.isLiked, likes: Math.max(0, item.likes + (post.isLiked ? -1 : 1)) }
      : item));
    try {
      await togglePostLike(post.id, user.id, post.isLiked);
    } catch (error) {
      await load();
      throw error;
    }
  };

  const commentOnPost = async (postId, commentText) => {
    if (!user?.id) throw new Error('Sign in to comment');
    const comment = await addPostComment(postId, commentText, user.id);
    setPosts((prev) => prev.map((item) => item.id === postId
      ? { ...item, comments: item.comments + 1 }
      : item));
    return comment;
  };

  const removePost = async (postId) => {
    await deletePost(postId);
    setPosts((prev) => prev.filter((item) => item.id !== postId));
  };

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  return {
    posts, text, setText, media, setMedia, pickMedia, userId: user?.id,
    searchText, setSearchText, searchResults, friends, friendRequests,
    selectedProfile, setSelectedProfile, selectedProfilePosts, selectedProfileFriends, selectedFriendState,
    peopleBusy, openPublicProfile, requestFriendship, handleFriendRequest,
    submit: () => postAction.run(), posting: postAction.loading,
    postError: postAction.error, loadError, refreshing, refresh,
    likePost, commentOnPost, removePost, getComments: getPostComments,
  };
}
